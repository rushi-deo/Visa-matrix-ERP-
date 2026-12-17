import supabase from "../../config/supabase.js";
import { fromSupabaseError } from "../../core/errors.js";
import { getRequiredOrganizationId } from "../../utils/tenantSecurity.js";

export const fetchApplicationsForReport = async (authContext) => {
  const organizationId = getRequiredOrganizationId(authContext);
  const { data, error } = await supabase
    .from("applications")
    .select("*")
    .eq("organization_id", organizationId);

  if (error) {
    throw fromSupabaseError(error, "Failed to load applications report.");
  }

  return data || [];
};

export const fetchCountriesForReport = async (countryIds) => {
  if (!countryIds.length) return [];
  const { data, error } = await supabase
    .from("countries")
    .select("id, country_name")
    .in("id", countryIds);
  if (error) {
    throw fromSupabaseError(error, "Failed to load country names for report.");
  }
  return data || [];
};

export const fetchVisaTypesForReport = async (visaTypeIds) => {
  if (!visaTypeIds.length) return [];
  const { data, error } = await supabase
    .from("visa_types")
    .select("id, visa_name")
    .in("id", visaTypeIds);
  if (error) {
    throw fromSupabaseError(error, "Failed to load visa types for report.");
  }
  return data || [];
};

export const fetchPaymentsForReport = async (authContext) => {
  const organizationId = getRequiredOrganizationId(authContext);
  const { data, error } = await supabase
    .from("payments")
    .select("*")
    .eq("organization_id", organizationId)

  if (error) {
    throw fromSupabaseError(error, "Failed to load payments report.");
  }

  const payments = data || [];
  const invoiceIds = [...new Set(payments.map((payment) => payment.invoice_id).filter(Boolean))];
  const applicationIds = [...new Set(payments.map((payment) => payment.application_id).filter(Boolean))];

  const [invoiceResult, applicationResult] = await Promise.all([
    invoiceIds.length
      ? supabase
          .from("invoices")
          .select("id")
          .eq("organization_id", organizationId)
          .in("id", invoiceIds)
      : Promise.resolve({ data: [], error: null }),
    applicationIds.length
      ? supabase
          .from("applications")
          .select("id")
          .eq("organization_id", organizationId)
          .in("id", applicationIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (invoiceResult.error) {
    throw fromSupabaseError(invoiceResult.error, "Failed to validate payment invoices for report.");
  }
  if (applicationResult.error) {
    throw fromSupabaseError(applicationResult.error, "Failed to validate payment applications for report.");
  }

  const scopedInvoiceIds = new Set((invoiceResult.data || []).map((invoice) => String(invoice.id)));
  const scopedApplicationIds = new Set((applicationResult.data || []).map((application) => String(application.id)));
  return payments.filter((payment) =>
    (!payment.invoice_id || scopedInvoiceIds.has(String(payment.invoice_id))) &&
    (!payment.application_id || scopedApplicationIds.has(String(payment.application_id)))
  );
};

export const fetchUsersForReport = async (authContext) => {
  const organizationId = getRequiredOrganizationId(authContext);
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, email, organization_id, user_roles(role_id, roles(name, organization_id))")
    .eq("organization_id", organizationId);

  if (error) {
    throw fromSupabaseError(error, "Failed to load user report.");
  }

  return (data || []).map((profile) => {
    const assignment =
      profile.user_roles?.length === 1 ? profile.user_roles[0] : null;
    const role =
      assignment?.roles?.organization_id === profile.organization_id
        ? assignment.roles.name
        : null;

    return {
      ...profile,
      currentRole: role,
      role,
    };
  });
};

export const fetchTasksForReport = async (authContext) => {
  const organizationId = getRequiredOrganizationId(authContext);
  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("organization_id", organizationId);

  if (error) {
    throw fromSupabaseError(error, "Failed to load tasks report.");
  }

  return data || [];
};
