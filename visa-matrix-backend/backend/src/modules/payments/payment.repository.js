import { createCrudRepository } from "../../core/baseRepository.js";
import supabase from "../../config/supabase.js";
import { fromSupabaseError, NotFoundError } from "../../core/errors.js";
import { buildPaginationMeta, getPaginationOptions } from "../../utils/pagination.js";
import { getRequiredOrganizationId } from "../../utils/tenantSecurity.js";

const paymentCrudRepository = createCrudRepository({
  tableName: "payments",
  allowedFilters: ["organization_id", "payment_status", "currency"],
});

const requireOrganizationId = (organizationId) =>
  getRequiredOrganizationId({ organizationId });

const sanitizeSearchTerm = (value) => String(value || "")
  .trim()
  .replace(/[(),]/g, " ")
  .replace(/\s+/g, " ")
  .trim();

export const listPayments = async (query = {}, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  let invoiceIds = null;
  if (query.applicationId) {
    const { data: invoices, error: invoiceError } = await supabase
      .from("invoices")
      .select("id")
      .eq("organization_id", tenantId)
      .eq("application_id", query.applicationId);
    if (invoiceError) {
      throw fromSupabaseError(invoiceError, "Failed to resolve application invoices.");
    }
    invoiceIds = (invoices || []).map((invoice) => invoice.id);
  }

  const pagination = getPaginationOptions(query.page, query.limit);
  let request = supabase
    .from("payments")
    .select("*", { count: "exact" })
    .eq("organization_id", tenantId)
    .not("invoice_id", "is", null);
  if (invoiceIds) {
    if (!invoiceIds.length) {
      return {
        items: [],
        pagination: buildPaginationMeta(0, pagination.page, pagination.limit),
      };
    }
    request = request.in("invoice_id", invoiceIds);
  }
  if (query.status) request = request.eq("payment_status", query.status);
  if (query.currency) request = request.eq("currency", query.currency);

  const normalizedSearch = sanitizeSearchTerm(query.search);
  if (normalizedSearch) {
    request = request.or([
      `invoice_number.ilike.%${normalizedSearch}%`,
      `payment_method.ilike.%${normalizedSearch}%`,
      `provider_ref.ilike.%${normalizedSearch}%`,
    ].join(","));
  }

  const { data, error, count } = await request
    .order("created_at", { ascending: false })
    .range(pagination.from, pagination.to);
  if (error) throw fromSupabaseError(error, "Failed to list payments.");

  return {
    items: data || [],
    pagination: buildPaginationMeta(count || 0, pagination.page, pagination.limit),
  };
};

export const getPaymentById = async (id, organizationId) => {
  const tenantId = requireOrganizationId(organizationId);
  const { data, error } = await supabase
    .from("payments")
    .select("*")
    .eq("id", id)
    .eq("organization_id", tenantId)
    .maybeSingle();
  if (error) throw fromSupabaseError(error, "Failed to fetch payment record.");
  if (!data) throw new NotFoundError("Payment record not found.");
  return data;
};

export const createPayment = (payload) => paymentCrudRepository.create(payload);
