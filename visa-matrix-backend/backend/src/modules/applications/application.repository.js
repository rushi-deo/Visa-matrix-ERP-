import supabase from "../../config/supabase.js";
import { createCrudRepository } from "../../core/baseRepository.js";
import {
  ForbiddenError,
  NotFoundError,
  RequestValidationError,
  fromSupabaseError,
} from "../../core/errors.js";

const applicationCrudRepository = createCrudRepository({
  tableName: "applications",
  defaultOrder: "created_at",
  allowedFilters: [
    "customer_id",
    "country_id",
    "visa_type_id",
    "assigned_to",
    "status",
    "application_status",
    "organization_id",
  ],
  allowedOrderColumns: [
    "created_at",
    "updated_at",
    "customer_id",
    "country_id",
    "status",
    "application_status",
    "reference_no",
    "submission_date",
    "embassy_date",
    "decision_date",
  ],
});

const requireOrganizationId = (organizationId) => {
  if (typeof organizationId !== "string" || !organizationId.trim()) {
    throw new ForbiddenError("User organization context is required.");
  }
  return organizationId;
};

export const getApplicationStorageOrganizationId = async (organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const { data, error } = await supabase
    .from("organization_legacy_codes")
    .select("legacy_code")
    .eq("organization_id", tenantId)
    .maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to resolve application organization mapping.");
  if (!data) return tenantId;
  if (typeof data.legacy_code !== "string" || !data.legacy_code.trim()) {
    throw new ForbiddenError("Application organization mapping is invalid.");
  }
  return data.legacy_code;
};

export const normalizeApplicationOrganization = (application, organizationId) =>
  application
    ? { ...application, organization_id: requireOrganizationId(organizationId) }
    : application;

const isUuid = (value) =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

const assertQuerySucceeded = (result, message) => {
  if (result.error) throw fromSupabaseError(result.error, message);
  return result.data || [];
};

export const loadApplicationRelationships = async (applications = [], organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const customerIds = [...new Set(
    applications
      .flatMap((item) => [item.customer_id, item.profile_id])
      .filter((id) => id !== undefined && id !== null),
  )];
  const profileIds = [...new Set(
    applications
      .flatMap((item) => [item.assigned_to, item.user_id])
      .filter((id) => id !== undefined && id !== null),
  )];

  if (applications.some((application) => !application.customer_id)) {
    throw new ForbiddenError("Every application must belong to an organization-owned customer.");
  }
  if ([...customerIds, ...profileIds].some((id) => !isUuid(id))) {
    throw new RequestValidationError("Application customer and employee references must use UUIDs.");
  }

  const [customersResult, employeesResult] = await Promise.all([
    customerIds.length
      ? supabase
          .from("customers")
          .select("id, full_name, organization_id")
          .eq("organization_id", tenantId)
          .in("id", customerIds)
      : Promise.resolve({ data: [], error: null }),
    profileIds.length
      ? supabase
          .from("profiles")
          .select("id, full_name, organization_id")
          .eq("organization_id", tenantId)
          .in("id", profileIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const customers = assertQuerySucceeded(customersResult, "Failed to validate application customers.");
  const profiles = assertQuerySucceeded(employeesResult, "Failed to validate application employees.");
  const customersById = new Map(customers.map((row) => [String(row.id), row]));
  const profilesById = new Map(profiles.map((row) => [String(row.id), row]));

  for (const application of applications) {
    if (!customersById.has(String(application.customer_id))) {
      throw new ForbiddenError("Application customer must belong to the same organization.");
    }
    if (application.profile_id && !customersById.has(String(application.profile_id))) {
      throw new ForbiddenError("Application profile reference must belong to the same organization.");
    }
    if (application.assigned_to && !profilesById.has(String(application.assigned_to))) {
      throw new ForbiddenError("Application employee must belong to the same organization.");
    }
    if (application.user_id && !profilesById.has(String(application.user_id))) {
      throw new ForbiddenError("Application user reference must belong to the same organization.");
    }
  }

  return { customersById, profilesById };
};

export const assertApplicationEmployee = async (employeeId, organizationId) => {
  if (employeeId == null) return null;
  if (!isUuid(employeeId)) {
    throw new RequestValidationError("Application employee assignments must use employee UUIDs.");
  }
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, organization_id")
    .eq("id", employeeId)
    .eq("organization_id", requireOrganizationId(organizationId))
    .maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to validate application employee.");
  if (!data) throw new ForbiddenError("Application employee must belong to the same organization.");
  return data;
};

const buildApplicationDisplayRow = (application, relations = {}) => {
  const customer = relations.customersById?.get(String(application.customer_id));
  const country = relations.countriesById?.get(String(application.country_id)) ?? null;
  const visaType = relations.visaTypesById?.get(String(application.visa_type_id)) ?? null;
  const payment = relations.paymentsByApplicationId?.get(String(application.id)) ?? null;
  const workflow = relations.workflowsByApplicationId?.get(String(application.id)) ?? null;

  return {
    ...application,
    application_number:
      application.reference_no ||
      application.application_number ||
      application.application_code ||
      application.id,
    customer_name: customer.full_name,
    destination_country: country?.country_name || application.destination_country || null,
    visa_type: visaType?.visa_name || application.visa_type || null,
    application_status:
      application.application_status || application.status || "draft",
    stage: workflow?.stage || application.stage || application.application_status || null,
    assigned_employee: application.assigned_to || application.assigned_employee || null,
    payment_status: payment?.payment_status || application.payment_status || null,
  };
};

const buildRelations = async (applications = [], organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const applicationIds = [...new Set(applications.map((item) => item.id).filter(Boolean))];
  const countryIds = [...new Set(applications.map((item) => item.country_id).filter(Boolean))];
  const visaTypeIds = [...new Set(applications.map((item) => item.visa_type_id).filter(Boolean))];
  const ownership = await loadApplicationRelationships(applications, tenantId);

  const [countriesResult, visaTypesResult, invoicesResult, workflowsResult] = await Promise.all([
    countryIds.length
      ? supabase.from("countries").select("id, country_name").in("id", countryIds)
      : Promise.resolve({ data: [], error: null }),
    visaTypeIds.length
      ? supabase.from("visa_types").select("id, visa_name").in("id", visaTypeIds)
      : Promise.resolve({ data: [], error: null }),
    applicationIds.length
      ? supabase
          .from("invoices")
          .select("id, application_id, status, organization_id")
          .eq("organization_id", tenantId)
          .in("application_id", applicationIds)
      : Promise.resolve({ data: [], error: null }),
    applicationIds.length
      ? supabase
          .from("workflows")
          .select("id, application_id, stage, organization_id, created_at")
          .eq("organization_id", tenantId)
          .in("application_id", applicationIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const countries = assertQuerySucceeded(countriesResult, "Failed to load application countries.");
  const visaTypes = assertQuerySucceeded(visaTypesResult, "Failed to load application visa types.");
  const invoices = assertQuerySucceeded(invoicesResult, "Failed to load application invoices.");
  const invoiceIds = invoices.map((invoice) => invoice.id).filter(Boolean);
  const paymentsResult = invoiceIds.length
    ? await supabase
        .from("payments")
        .select("id, invoice_id, payment_status, organization_id, created_at")
        .eq("organization_id", tenantId)
        .in("invoice_id", invoiceIds)
    : { data: [], error: null };
  const payments = assertQuerySucceeded(paymentsResult, "Failed to load application payments.");
  const applicationByInvoiceId = new Map(
    invoices.map((invoice) => [String(invoice.id), String(invoice.application_id)]),
  );
  const paymentsByApplicationId = new Map();
  payments
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
    .forEach((payment) => {
      const applicationId = applicationByInvoiceId.get(String(payment.invoice_id));
      if (applicationId && !paymentsByApplicationId.has(applicationId)) {
        paymentsByApplicationId.set(applicationId, payment);
      }
    });
  const workflows = assertQuerySucceeded(workflowsResult, "Failed to load application workflows.");

  return {
    ...ownership,
    countriesById: new Map(countries.map((row) => [String(row.id), row])),
    visaTypesById: new Map(visaTypes.map((row) => [String(row.id), row])),
    paymentsByApplicationId,
    workflowsByApplicationId: new Map(
      workflows
        .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
        .map((row) => [String(row.application_id), row]),
    ),
  };
};

export const listApplications = async (query = {}, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const storageOrganizationId = await getApplicationStorageOrganizationId(tenantId);
  const result = await applicationCrudRepository.list({
    page: query.page,
    limit: query.limit,
    filters: {
      customer_id: query.customerId,
      country_id: query.countryId,
      visa_type_id: query.visaTypeId,
      assigned_to: query.assignedTo,
      status: query.status,
      application_status: query.applicationStatus,
      organization_id: storageOrganizationId,
    },
    searchTerm: query.search,
    searchColumns: ["reference_no", "status", "application_status", "notes"],
  });
  const items = (result.items || []).map((application) =>
    normalizeApplicationOrganization(application, tenantId),
  );
  const relations = await buildRelations(items, tenantId);
  return {
    ...result,
    items: items.map((application) =>
      buildApplicationDisplayRow(application, relations),
    ),
  };
};

export const getApplicationById = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const storageOrganizationId = await getApplicationStorageOrganizationId(tenantId);
  const { data, error } = await supabase
    .from("applications")
    .select("*")
    .eq("id", id)
    .eq("organization_id", storageOrganizationId)
    .maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to fetch application record.");
  if (!data) throw new NotFoundError("applications record not found.");
  const application = normalizeApplicationOrganization(data, tenantId);
  await loadApplicationRelationships([application], tenantId);
  return application;
};

export const getApplicationForPricing = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const storageOrganizationId = await getApplicationStorageOrganizationId(tenantId);
  const { data, error } = await supabase
    .from("applications")
    .select("*, countries(name), visa_types(name)")
    .eq("id", id)
    .eq("organization_id", storageOrganizationId)
    .maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to fetch application pricing details.");
  if (!data) throw new NotFoundError("Application not found.");
  const application = normalizeApplicationOrganization(data, tenantId);
  await loadApplicationRelationships([application], tenantId);
  return application;
};

export const createApplication = async (payload) => {
  const tenantId = requireOrganizationId(payload?.organization_id);
  const storageOrganizationId = await getApplicationStorageOrganizationId(tenantId);
  if (!payload.customer_id) {
    throw new RequestValidationError("customer_id is required for every application.");
  }
  await loadApplicationRelationships([payload], tenantId);
  const application = await applicationCrudRepository.create({
    ...payload,
    organization_id: storageOrganizationId,
  });
  return normalizeApplicationOrganization(application, tenantId);
};

export const updateApplication = async (id, payload, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const storageOrganizationId = await getApplicationStorageOrganizationId(tenantId);
  const current = await getApplicationById(id, tenantId);
  if (
    payload.organization_id !== undefined &&
    String(payload.organization_id) !== String(tenantId)
  ) {
    throw new ForbiddenError("Cannot modify cross-organization application data.");
  }
  const next = { ...current, ...payload, organization_id: tenantId };
  if (!next.customer_id) throw new RequestValidationError("customer_id is required for every application.");
  await loadApplicationRelationships([next], tenantId);

  let query = supabase
    .from("applications")
    .update({ ...payload, organization_id: storageOrganizationId })
    .eq("id", id);
  query = query.eq("organization_id", storageOrganizationId);
  const { data, error } = await query.select("*").maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to update application record.");
  if (!data) throw new NotFoundError("applications record not found.");
  return normalizeApplicationOrganization(data, tenantId);
};

export const deleteApplication = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const storageOrganizationId = await getApplicationStorageOrganizationId(tenantId);
  await getApplicationById(id, tenantId);
  const { data, error } = await supabase
    .from("applications")
    .delete()
    .eq("id", id)
    .eq("organization_id", storageOrganizationId)
    .select("id")
    .maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to delete application record.");
  if (!data) throw new NotFoundError("applications record not found.");
  return data;
};

export const deleteApplicationById = (id, organizationId) =>
  deleteApplication(id, organizationId);
