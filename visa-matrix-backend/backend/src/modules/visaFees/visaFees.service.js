import { getTenantOrganizationScope } from "../../utils/tenantSecurity.js";
import { listVisaFeeImports } from "./visaFees.repository.js";

export const getVisaFees = async (country, visaType, authContext = {}) => {
  const organizationId = getTenantOrganizationScope(authContext);
  return listVisaFeeImports(organizationId, { country, visaType });
};
