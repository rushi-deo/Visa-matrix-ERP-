import { createCrudRepository } from "../../core/baseRepository.js";
import supabase from "../../config/supabase.js";
import { ConflictError, fromSupabaseError, NotFoundError } from "../../core/errors.js";
import { getRequiredOrganizationId } from "../../utils/tenantSecurity.js";

const requireOrganizationId = (organizationId) =>
  getRequiredOrganizationId({ organizationId });
const invoiceCrudRepository = createCrudRepository({
  tableName: "invoices",
  allowedFilters: ["organization_id"],
});

export const listInvoices = (query = {}, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  return invoiceCrudRepository.list({
    page: query.page,
    limit: query.limit,
    searchTerm: query.search,
    filters: { organization_id: tenantId },
    searchColumns: [
      "invoice_number",
      "invoice_code",
      "status",
    ],
  });
};

export const getInvoiceById = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const request = supabase
    .from("invoices")
    .select("*")
    .eq("id", id)
    .eq("organization_id", tenantId);
  const { data, error } = await request.maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to fetch invoice record.");
  if (!data) throw new NotFoundError("Invoice record not found.");
  return data;
};

export const createInvoice = (payload) =>
  invoiceCrudRepository.create(payload);

export const updateInvoice = async (
  id,
  payload,
  organizationId,
  expectedUpdatedAt,
) => {
  const tenantId = requireOrganizationId(organizationId);
  let request = supabase
    .from("invoices")
    .update(payload)
    .eq("id", id)
    .eq("organization_id", tenantId);
  if (expectedUpdatedAt !== undefined) {
    request = expectedUpdatedAt
      ? request.eq("updated_at", expectedUpdatedAt)
      : request.is("updated_at", null);
  }
  const { data, error } = await request.select("*").maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to update invoice record.");
  if (!data) {
    if (expectedUpdatedAt !== undefined) {
      throw new ConflictError("Invoice changed while being updated. Reload and retry.");
    }
    throw new NotFoundError("Invoice record not found.");
  }
  return data;
};

export const reconcileInvoice = async (
  id,
  expectedUpdatedAt,
  payload,
  organizationId,
) => {
  const tenantId = requireOrganizationId(organizationId);
  let request = supabase
    .from("invoices")
    .update(payload)
    .eq("id", id)
    .eq("organization_id", tenantId);
  request = expectedUpdatedAt
    ? request.eq("updated_at", expectedUpdatedAt)
    : request.is("updated_at", null);
  const { data, error } = await request.select("*").maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to reconcile invoice payment status.");
  if (!data) {
    throw new ConflictError("Invoice changed while recording payment. Please retry.");
  }
  return data;
};

export const deleteInvoice = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const request = supabase
    .from("invoices")
    .delete()
    .eq("id", id)
    .eq("organization_id", tenantId);
  const { data, error } = await request.select("id").maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to delete invoice record.");
  if (!data) throw new NotFoundError("Invoice record not found.");
  return data;
};
export const getInvoiceDetails = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const request = supabase
    .from("invoices")
    .select("*, customers(*), applications(*)")
    .eq("id", id)
    .eq("organization_id", tenantId);
  const { data, error } = await request.maybeSingle();

  if (error) throw fromSupabaseError(error, "Failed to fetch invoice details.");
  if (!data) throw new NotFoundError("Invoice record not found.");

  const [itemsResult, paymentsResult] = await Promise.all([
    supabase.from("invoice_items").select("*").eq("invoice_id", data.id),
    supabase
      .from("payments")
      .select("*")
      .eq("invoice_id", data.id)
      .eq("organization_id", tenantId),
  ]);
  if (itemsResult.error) {
    throw fromSupabaseError(itemsResult.error, "Failed to fetch invoice items.");
  }
  if (paymentsResult.error) {
    throw fromSupabaseError(paymentsResult.error, "Failed to fetch invoice payments.");
  }
  return {
    ...data,
    invoice_items: itemsResult.data || [],
    payments: paymentsResult.data || [],
  };
};

export const createInvoiceItems = async (items) => {
  if (!items.length) return [];
  const { data, error } = await supabase
    .from("invoice_items")
    .insert(items)
    .select("*");
  if (error) throw fromSupabaseError(error, "Failed to create invoice items.");
  return data || [];
};
