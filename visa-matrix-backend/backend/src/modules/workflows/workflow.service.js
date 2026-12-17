import { enqueueWorkflowJob } from "../../jobs/workflowJob.js";
import logger from "../../core/logger.js";
import { emitSystemNotification } from "../notifications/notification.service.js";
import { createTaskRecord } from "../tasks/task.service.js";
import { deleteTask } from "../tasks/task.repository.js";
import { getApplication } from "../applications/application.service.js";
import { AppError, ForbiddenError } from "../../core/errors.js";
import {
  applyTenantToPayload,
  assertTenantAccess,
  getTenantOrganizationScope,
} from "../../utils/tenantSecurity.js";
import {
  createWorkflow,
  deleteWorkflow,
  getWorkflowById,
  listWorkflowStepsByTrigger,
  listWorkflows,
  updateWorkflow,
} from "./workflow.repository.js";

const defaultSteps = [
  {
    step_type: "create_task",
  },
  {
    step_type: "notify_agent",
  },
  {
    step_type: "request_documents",
  },
];

const executeStep = async (step, application, authContext, deferSideEffects, deferredNotifications) => {
  switch (step.step_type) {
    case "create_task": {
      return createTaskRecord({
        application_id: application.id,
        title: "Process visa application",
        description:
          "Review the application, verify documents, and continue the workflow.",
        assigned_to: authContext.userId || null,
        status: "open",
        priority: "high",
      }, authContext);
    }

    case "notify_agent": {
      const notification = {
        userId: authContext.userId || null,
        applicationId: application.id,
        type: "workflow_notification",
        title: "Workflow action: notify agent",
        message: `Application ${application.id} requires agent action.`,
        channel: "in_app",
      };
      if (deferSideEffects) deferredNotifications.push(notification);
      else await emitSystemNotification(notification);
      break;
    }

    case "request_documents": {
      const notification = {
        userId: authContext.userId || null,
        applicationId: application.id,
        type: "documents_requested",
        title: "Documents requested",
        message: `Additional documents may be required for application ${application.id}.`,
        channel: "email",
      };
      if (deferSideEffects) deferredNotifications.push(notification);
      else await emitSystemNotification(notification);
      break;
    }

    default:
      break;
  }
};

const assertWorkflowApplicationOwnership = async (workflow, authContext) => {
  assertTenantAccess(workflow, authContext, "workflow");
  if (workflow.application_id) {
    const application = await getApplication(workflow.application_id, authContext);
    if (String(application.organization_id) !== String(workflow.organization_id)) {
      throw new ForbiddenError("Workflow organization does not match its application.");
    }
  }
  return workflow;
};

export const getWorkflows = async (query = {}, authContext = {}) => {
  const result = await listWorkflows(query, getTenantOrganizationScope(authContext));
  const items = await Promise.all((result.items || []).map((workflow) =>
    assertWorkflowApplicationOwnership(workflow, authContext),
  ));
  return { ...result, items };
};
export const getWorkflow = async (id, authContext = {}) => {
  const workflow = await getWorkflowById(id, getTenantOrganizationScope(authContext));
  return assertWorkflowApplicationOwnership(workflow, authContext);
};
export const createWorkflowRecord = async (payload, authContext = {}) => {
  let organizationId = payload.organization_id;
  if (payload.application_id) {
    const application = await getApplication(payload.application_id, authContext);
    organizationId = application.organization_id;
  }
  return createWorkflow(applyTenantToPayload({
    ...payload,
    ...(organizationId ? { organization_id: organizationId } : {}),
  }, authContext));
};
export const updateWorkflowRecord = async (id, payload, authContext = {}) => {
  const organizationId = getTenantOrganizationScope(authContext);
  const current = await getWorkflowById(id, organizationId);
  await assertWorkflowApplicationOwnership(current, authContext);
  if (payload.application_id) {
    const application = await getApplication(payload.application_id, authContext);
    if (String(application.organization_id) !== String(current.organization_id)) {
      throw new ForbiddenError("Workflow application must belong to the workflow organization.");
    }
  }
  return updateWorkflow(id, applyTenantToPayload({
    ...payload,
    organization_id: current.organization_id,
  }, authContext), organizationId);
};
export const deleteWorkflowRecord = async (id, authContext = {}) => {
  const organizationId = getTenantOrganizationScope(authContext);
  const current = await getWorkflowById(id, organizationId);
  await assertWorkflowApplicationOwnership(current, authContext);
  return deleteWorkflow(id, organizationId);
};

export const executeWorkflowForApplication = async ({
  triggerKey = "application_created",
  application,
  authContext = {},
  deferSideEffects = false,
}) => {
  assertTenantAccess(application, authContext, "application");
  const configuredSteps = await listWorkflowStepsByTrigger(
    triggerKey,
    application.organization_id,
  );
  const stepsToExecute = configuredSteps.length ? configuredSteps : defaultSteps;
  const createdTasks = [];
  const deferredNotifications = [];

  try {
    for (const step of stepsToExecute) {
      const task = await executeStep(
        step,
        application,
        authContext,
        deferSideEffects,
        deferredNotifications,
      );
      if (task?.id) createdTasks.push(task);
    }
  } catch (error) {
    const cleanupFailures = [];
    for (const task of [...createdTasks].reverse()) {
      try {
        await deleteTask(task.id, application.organization_id);
      } catch (cleanupError) {
        cleanupFailures.push({
          taskId: task.id,
          message: cleanupError instanceof Error
            ? cleanupError.message
            : String(cleanupError),
        });
      }
    }
    if (cleanupFailures.length) {
      logger.error("Workflow task cleanup was incomplete", {
        applicationId: application.id,
        cause: error instanceof Error ? error.message : String(error),
        cleanupFailures,
      });
      throw new AppError(
        "Application workflow failed and task cleanup was incomplete.",
        500,
        { applicationId: application.id, cleanupFailures },
      );
    }
    throw error;
  }

  const dispatchSideEffects = async () => {
    const notificationResults = await Promise.allSettled(
      deferredNotifications.map((notification) => emitSystemNotification(notification)),
    );
    let job = null;
    let jobError = null;
    try {
      job = await enqueueWorkflowJob({
        triggerKey,
        applicationId: application.id,
      });
    } catch (error) {
      jobError = error;
    }
    const failures = notificationResults
      .map((result, index) => result.status === "rejected"
        ? {
            step: "notification",
            index,
            message: result.reason instanceof Error
              ? result.reason.message
              : String(result.reason),
          }
        : null)
      .filter(Boolean);
    if (jobError) {
      failures.push({
        step: "workflow_job",
        message: jobError instanceof Error ? jobError.message : String(jobError),
      });
    }
    if (failures.length) {
      throw new AppError("Workflow side effects could not all be dispatched.", 500, {
        applicationId: application.id,
        failures,
      });
    }
    logger.info("Workflow side effects dispatched", {
      triggerKey,
      applicationId: application.id,
      jobId: job?.id || null,
    });
  };

  if (deferSideEffects) {
    logger.info("Workflow prepared for application", {
      triggerKey,
      applicationId: application.id,
      stepsExecuted: stepsToExecute.length,
    });
    return {
      triggerKey,
      applicationId: application.id,
      stepsExecuted: stepsToExecute.length,
      createdTasks,
      dispatchSideEffects,
    };
  }

  const job = await enqueueWorkflowJob({
    triggerKey,
    applicationId: application.id,
  });
  logger.info("Workflow executed for application", {
    triggerKey,
    applicationId: application.id,
    stepsExecuted: stepsToExecute.length,
    jobId: job?.id || null,
  });

  return {
    triggerKey,
    applicationId: application.id,
    stepsExecuted: stepsToExecute.length,
    createdTasks,
  };
};
