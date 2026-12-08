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

export const fetchPaymentsForReport = async (authContext) => {
  const organizationId = getRequiredOrganizationId(authContext);
  const { data, error } = await supabase
    .from("payments")
    .select("*")
    .eq("organization_id", organizationId)
    .not("invoice_id", "is", null);

  if (error) {
    throw fromSupabaseError(error, "Failed to load payments report.");
  }

  const payments = data || [];
  const invoiceIds = [...new Set(payments.map((payment) => payment.invoice_id).filter(Boolean))];
  if (!invoiceIds.length) return [];

  const { data: invoices, error: invoiceError } = await supabase
    .from("invoices")
    .select("id")
    .eq("organization_id", organizationId)
    .in("id", invoiceIds);
  if (invoiceError) {
    throw fromSupabaseError(invoiceError, "Failed to validate payment invoices for report.");
  }

  const scopedInvoiceIds = new Set((invoices || []).map((invoice) => String(invoice.id)));
  return payments.filter((payment) => scopedInvoiceIds.has(String(payment.invoice_id)));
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
