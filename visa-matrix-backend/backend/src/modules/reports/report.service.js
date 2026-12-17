import {
  fetchApplicationsForReport,
  fetchCountriesForReport,
  fetchPaymentsForReport,
  fetchTasksForReport,
  fetchUsersForReport,
  fetchVisaTypesForReport,
} from "./report.repository.js";
import { normalizeRoleCode } from "../../config/rbac.js";

const getApplicationStatus = (application) => {
  return application.status || application.application_status || "unknown";
};

const getPaymentStatus = (payment) => {
  return payment.payment_status || payment.status || "unknown";
};

export const getApplicationsReport = async (authContext) => {
  const applications = await fetchApplicationsForReport(authContext);
  const countryIds = [...new Set(applications.map((application) => application.country_id).filter(Boolean))];
  const visaTypeIds = [...new Set(applications.map((application) => application.visa_type_id).filter(Boolean))];
  const [countries, visaTypes] = await Promise.all([
    fetchCountriesForReport(countryIds),
    fetchVisaTypesForReport(visaTypeIds),
  ]);
  const countryNames = new Map(
    countries.map((country) => [String(country.id), country.country_name]),
  );
  const visaTypeNames = new Map(
    visaTypes.map((visaType) => [String(visaType.id), visaType.visa_name]),
  );

  const byStatus = applications.reduce((result, application) => {
    const key = getApplicationStatus(application);
    result[key] = (result[key] || 0) + 1;
    return result;
  }, {});

  const byCountry = applications.reduce((result, application) => {
    const key = application.country_id || "unknown";
    result[key] = (result[key] || 0) + 1;
    return result;
  }, {});
  const byCountryName = applications.reduce((result, application) => {
    const key = application.country_id
      ? countryNames.get(String(application.country_id)) || "Unlisted country"
      : "Country not specified";
    result[key] = (result[key] || 0) + 1;
    return result;
  }, {});
  const byVisaType = applications.reduce((result, application) => {
    const key = application.visa_type_id
      ? visaTypeNames.get(String(application.visa_type_id)) || "Unlisted visa type"
      : "Visa type not specified";
    result[key] = (result[key] || 0) + 1;
    return result;
  }, {});

  return {
    total: applications.length,
    byStatus,
    byCountry,
    byCountryName,
    byVisaType,
  };
};

export const getRevenueReport = async (authContext) => {
  const payments = await fetchPaymentsForReport(authContext);

  const totals = payments.reduce((result, payment) => {
    const currency = String(payment.currency || "UNKNOWN").trim().toUpperCase();
    const amount = Number(payment.amount || 0);

    if (!result[currency]) {
      result[currency] = {
        currency,
        totalAmount: 0,
        paidAmount: 0,
        pendingAmount: 0,
        failedAmount: 0,
      };
    }

    result[currency].totalAmount += amount;

    switch (getPaymentStatus(payment)) {
      case "paid":
        result[currency].paidAmount += amount;
        break;
      case "failed":
        result[currency].failedAmount += amount;
        break;
      default:
        result[currency].pendingAmount += amount;
        break;
    }

    return result;
  }, {});

  return {
    currencies: Object.values(totals),
    totalPayments: payments.length,
  };
};

export const getAgentsReport = async (authContext) => {
  const [users, tasks] = await Promise.all([
    fetchUsersForReport(authContext),
    fetchTasksForReport(authContext),
  ]);

  const agents = users.filter((user) =>
    ["agent", "case_manager", "visa_officer"].includes(
      normalizeRoleCode(user.currentRole || user.role),
    ),
  );

  return {
    agents: agents.map((user) => {
      const assignedTasks = tasks.filter((task) => {
        return String(task.assigned_to || "") === String(user.id);
      });

      const completedTasks = assignedTasks.filter((task) => {
        return ["completed", "done", "closed"].includes(
          String(task.status || "").toLowerCase()
        );
      });

      return {
        userId: user.id,
        fullName: user.full_name || user.name || user.email,
        role: user.role,
        assignedTasks: assignedTasks.length,
        completedTasks: completedTasks.length,
      };
    }),
  };
};
