import { emitSystemNotification } from "../notifications/notification.service.js";
import { executeWorkflowForApplication } from "../workflows/workflow.service.js";
import logger from "../../core/logger.js";
import { createRollbackTransaction } from "../../core/transaction.js";
import { createInvoice } from "../../services/invoice.service.js";
import { generateQuotation } from "../../services/quotation.service.js";
import { deleteInvoiceRecord } from "../invoices/invoice.service.js";
import { deleteQuotation } from "../Quotation/quotation.repository.js";
import { deleteTask } from "../tasks/task.repository.js";
import { eventPublisher } from "../../platform/events/index.js";
import { getCustomerById } from "../customers/customer.repository.js";
import {
  AppError,
  AuthenticationError,
  ForbiddenError,
  RequestValidationError,
} from "../../core/errors.js";
import {
  createApplication,
  deleteApplicationById,
  deleteApplication,
  getApplicationById,
  getApplicationForPricing as getApplicationForPricingRecord,
  listApplications,
  updateApplication,
  assertApplicationEmployee,
} from "./application.repository.js";
import {
  recordApplicationEvent,
  recordApplicationStatusHistory,
  recordAuditLog,
} from "./application.events.js";
import {
  APPLICATION_STATUSES,
  assertApplicationTransition,
  normalizeApplicationStatus,
} from "./application.stateMachine.js";
import {
  applyTenantToPayload,
  assertTenantAccess,
  getTenantOrganizationScope,
} from "../../utils/tenantSecurity.js";

const resolveApplicationStatus = (application) => {
  return application.status || application.application_status || APPLICATION_STATUSES.DRAFT;
};

const requireApplicationContext = (authContext = {}) => {
  if (typeof authContext.userId !== "string" || !authContext.userId.trim()) {
    throw new AuthenticationError();
  }
  return {
    userId: authContext.userId,
    organizationId: getTenantOrganizationScope(authContext),
  };
};

export const getApplications = async (query = {}, authContext = {}) => {
  const { organizationId } = requireApplicationContext(authContext);
  return listApplications(query, organizationId);
};
export const getApplication = async (id, authContext = {}) => {
  const { organizationId } = requireApplicationContext(authContext);
  const application = await getApplicationById(
    id,
    organizationId,
  );
  return assertTenantAccess(application, authContext, "application");
};

export const getApplicationForPricing = async (id, authContext = {}) => {
  const { organizationId } = requireApplicationContext(authContext);
  const application = await getApplicationForPricingRecord(id, organizationId);
  return assertTenantAccess(application, authContext, "application");
};

export const createApplicationRecord = async (payload, authContext = {}) => {
  const { organizationId } = requireApplicationContext(authContext);
  if (!payload.customer_id) {
    throw new RequestValidationError("customer_id is required for every application.");
  }
  if (!payload.country_id || !payload.visa_type_id) {
    throw new RequestValidationError(
      "country_id and visa_type_id are required for every application.",
    );
  }
  const transaction = createRollbackTransaction();
  const nextPayload =
    payload.status || payload.application_status
      ? payload
      : {
          ...payload,
          status: APPLICATION_STATUSES.DRAFT,
        };
  const tenantPayload = applyTenantToPayload(nextPayload, authContext);

  if (tenantPayload.assigned_to) {
    await assertApplicationEmployee(tenantPayload.assigned_to, organizationId);
  }

  if (tenantPayload.customer_id) {
    const customer = await getCustomerById(tenantPayload.customer_id, organizationId);
    assertTenantAccess(customer, authContext, "customer");
    if (String(customer.organization_id) !== String(tenantPayload.organization_id)) {
      throw new ForbiddenError("Application customer belongs to another organization.");
    }
  }

  let application;

  try {
    application = await createApplication(tenantPayload);
    transaction.addRollback("delete_application", () =>
      deleteApplicationById(application.id, organizationId)
    );
    assertTenantAccess(application, authContext, "application");

    const quotation = await generateQuotation(application.id, authContext);
    transaction.addRollback("delete_application_quotation", () =>
      deleteQuotation(quotation.id, organizationId),
    );
    const invoice = await createInvoice(quotation.id, authContext);
    transaction.addRollback("delete_application_invoice", () =>
      deleteInvoiceRecord(invoice.id, authContext),
    );

    const workflow = await executeWorkflowForApplication({
      triggerKey: "application_created",
      application,
      authContext,
      deferSideEffects: true,
    });
    for (const task of workflow.createdTasks) {
      transaction.addRollback(`delete_application_workflow_task_${task.id}`, () =>
        deleteTask(task.id, organizationId),
      );
    }

    await recordApplicationStatusHistory({
      applicationId: application.id,
      fromStatus: null,
      toStatus: resolveApplicationStatus(application),
      changedBy: authContext.userId || null,
      reason: "application_created",
    });

    await recordApplicationEvent({
      applicationId: application.id,
      eventType: "application_created",
      actorId: authContext.userId || null,
      title: "Application created",
      metadata: {
        status: resolveApplicationStatus(application),
      },
    });

    await recordAuditLog({
      actorId: authContext.userId || null,
      action: "create",
      entityType: "application",
      entityId: application.id,
      organizationId: application.organization_id,
      after: application,
    });

    try {
      await workflow.dispatchSideEffects();
    } catch (sideEffectError) {
      logger.error("Application workflow side effects failed after persistence", {
        applicationId: application.id,
        error: sideEffectError instanceof Error
          ? sideEffectError.message
          : String(sideEffectError),
        details: sideEffectError?.details || null,
      });
    }

    try {
      await eventPublisher.publish({
        module: "applications",
        action: "created",
        entityType: "application",
        entityId: application.id,
        actorId: authContext.userId || null,
        timestamp: new Date().toISOString(),
        metadata: {
          source: "application.service.createApplicationRecord",
          status: resolveApplicationStatus(application),
          tenantId: organizationId,
        },
      });
    } catch (eventError) {
      logger.error("Application creation event publish failed after persistence", {
        applicationId: application.id,
        error: eventError instanceof Error ? eventError.message : eventError,
      });
    }

    return {
      ...application,
      quotation,
      invoice,
    };
  } catch (error) {
    logger.error("Application creation flow failed", {
      applicationId: application?.id || null,
      error: error.message,
      details: error.details || null,
    });

    const cleanupFailures = await transaction.rollback(error);
    if (cleanupFailures.length) {
      throw new AppError(
        "Application creation failed and cleanup was incomplete. Contact an administrator.",
        500,
        {
          applicationId: application?.id || null,
          cause: error.message,
          cleanupFailures,
        },
      );
    }
    throw error;
  }
};

export const updateApplicationRecord = async (id, payload, authContext = {}) => {
  const { organizationId } = requireApplicationContext(authContext);
  const currentApplication = await getApplicationById(id, organizationId);
  assertTenantAccess(currentApplication, authContext, "application");
  if (payload.customer_id && payload.customer_id !== currentApplication.customer_id) {
    const customer = await getCustomerById(payload.customer_id, organizationId);
    assertTenantAccess(customer, authContext, "customer");
    if (String(customer.organization_id) !== String(currentApplication.organization_id)) {
      throw new ForbiddenError("Application customer belongs to another organization.");
    }
  }
  if (payload.assigned_to !== undefined && payload.assigned_to !== null) {
    await assertApplicationEmployee(payload.assigned_to, organizationId);
  }
  const previousStatus = resolveApplicationStatus(currentApplication);
  const requestedStatus = payload.status || payload.application_status;

  if (requestedStatus) {
    const { to } = assertApplicationTransition(previousStatus, requestedStatus);
    payload = {
      ...payload,
      status: to,
      application_status: to,
    };
  }

  const updatedApplication = await updateApplication(
    id,
    applyTenantToPayload({
      ...payload,
      organization_id: currentApplication.organization_id,
    }, authContext),
    organizationId,
  );
  const nextStatus = resolveApplicationStatus(updatedApplication);

  if (previousStatus !== nextStatus) {
    await recordApplicationStatusHistory({
      applicationId: id,
      fromStatus: normalizeApplicationStatus(previousStatus),
      toStatus: normalizeApplicationStatus(nextStatus),
      changedBy: authContext.userId || null,
      reason: payload.status_reason || null,
    });

    await recordApplicationEvent({
      applicationId: id,
      eventType: "status_changed",
      actorId: authContext.userId || null,
      title: "Application status changed",
      description: `Application changed from ${previousStatus} to ${nextStatus}.`,
      metadata: {
        previousStatus,
        nextStatus,
      },
    });

    await emitSystemNotification({
      userId: authContext.userId || null,
      applicationId: id,
      type: "application_status_updated",
      title: "Application status updated",
      message: `Application ${id} changed from ${previousStatus} to ${nextStatus}.`,
      metadata: {
        previousStatus,
        nextStatus,
      },
    });
  }

  await recordAuditLog({
    actorId: authContext.userId || null,
    action: "update",
    entityType: "application",
    entityId: id,
    organizationId: currentApplication.organization_id,
    before: currentApplication,
    after: updatedApplication,
  });

  return updatedApplication;
};

export const deleteApplicationRecord = async (id, authContext = {}) => {
  const { organizationId } = requireApplicationContext(authContext);
  const currentApplication = await getApplicationById(id, organizationId);
  assertTenantAccess(currentApplication, authContext, "application");
  return deleteApplication(id, organizationId);
};
