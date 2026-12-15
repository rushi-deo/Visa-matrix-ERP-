import { randomUUID } from 'node:crypto';

import type { BrainContext } from '../brain/types.js';
import type { ConnectorManager } from '../connectors/types.js';
import type { EngineManager } from '../engines/core/types.js';
import type { EventBus } from '../events/event-bus.js';
import { createContainer } from '../infrastructure/container/container.js';
import { registerCoreServices } from '../infrastructure/container/registrations.js';
import { AgentManagerToken, AutomationManagerToken, ConnectorManagerToken, EngineManagerToken, EventBusToken, KnowledgeManagerToken, MemoryManagerToken, PlannerToken, PluginManagerToken, RuntimeToken, ToolManagerToken } from '../infrastructure/container/service-tokens.js';
import type { KnowledgeDocument, KnowledgeManager } from '../knowledge/types.js';
import type { MemoryManager, MemoryRecord, MemoryType } from '../memory/types.js';
import type { PluginManager } from '../plugins/manager.js';
import type { PlatformRuntime } from '../runtime/types.js';
import type { ToolManager } from '../tools/types.js';
import type { AgentContext, AgentManager, AgentTask, WorkerContext } from '../workforce/types.js';
import { cloneExecutionContext, createExecutionContextBuilder } from './context-builder.js';
import type { ExecutionContext, ExecutionPlan, ExecutionRequest, ExecutionResult, ExecutionState } from './types.js';

const safeJson = (value: unknown): string => {
  try {
    return JSON.stringify(value);
  } catch {
    return '{}';
  }
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const getVisaKnowledgeRows = (data: unknown): readonly Record<string, unknown>[] => {
  if (Array.isArray(data) && data.every(isRecord)) return data;
  if (isRecord(data) && Array.isArray(data.items) && data.items.every(isRecord)) {
    return data.items;
  }
  throw new Error('ERP returned an invalid visa knowledge result');
};

const createVisaKnowledgeDocument = (
  row: Record<string, unknown>,
  organizationId: string,
): KnowledgeDocument => {
  if (typeof row.id !== 'string' || typeof row.title !== 'string' || !row.title.trim()) {
    throw new Error('ERP returned a visa knowledge record without a source reference');
  }
  const description = typeof row.description === 'string' ? row.description : '';
  return {
    metadata: {
      id: row.id,
      version: '1',
      source: 'visa_requirements',
      organizationId,
      tags: ['visa-requirement'],
      createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
      updatedAt: typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
    },
    title: row.title,
    content: `${row.title}\n${description}${row.is_required === true ? '\nRequired: yes' : ''}`.trim(),
  };
};

const createAgentTaskInput = (context: ExecutionContext): NonNullable<AgentTask['input']> => ({
  request: context.request,
  metadata: context.metadata ?? {},
  memory: (context.metadata?.memory as readonly MemoryRecord[] | undefined) ?? [],
  knowledge: (context.metadata?.knowledge as readonly KnowledgeDocument[] | undefined) ?? [],
});

const publishLifecycle = async (
  events: EventBus<Record<string, unknown>> | undefined,
  type: string,
  payload: Record<string, unknown>,
): Promise<void> => {
  if (!events) {
    return;
  }

  try {
    await events.publish({ type, ...payload });
  } catch {
    // Lifecycle telemetry is best-effort.
  }
};

const getIntegrationFailureDetails = (error: unknown): string => {
  if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }

  return 'INTEGRATION_EXECUTION_FAILED';
};

const getPlannerRequest = (request: ExecutionRequest): ExecutionRequest => {
  const traceId =
    typeof request.metadata?.traceId === 'string' && request.metadata.traceId.length <= 200
      ? request.metadata.traceId
      : undefined;
  return {
    id: request.id,
    source: request.source,
    ...(request.correlationId ? { correlationId: request.correlationId } : {}),
    ...(request.payload ? { payload: request.payload } : {}),
    ...(traceId ? { metadata: { traceId } } : {}),
  };
};

export interface ExecutionPipeline {
  validate(context: ExecutionContext): Promise<ExecutionState>;
  buildContext(context: ExecutionContext): Promise<ExecutionContext>;
  loadMemory(context: ExecutionContext): Promise<ExecutionContext>;
  loadKnowledge(context: ExecutionContext): Promise<ExecutionContext>;
  createPlan(context: ExecutionContext): Promise<ExecutionPlan>;
  resolveAgents(context: ExecutionContext): Promise<ExecutionContext>;
  resolveTools(context: ExecutionContext): Promise<ExecutionContext>;
  plan(context: ExecutionContext): Promise<ExecutionPlan>;
  execute(context: ExecutionContext, plan: ExecutionPlan): Promise<ExecutionResult>;
  observe(context: ExecutionContext, result: ExecutionResult): Promise<ExecutionState>;
  audit(context: ExecutionContext, result: ExecutionResult): Promise<ExecutionState>;
  complete(context: ExecutionContext, result: ExecutionResult): Promise<ExecutionState>;
  buildResponse(context: ExecutionContext, result: ExecutionResult): Promise<ExecutionResult>;
  recover(context: ExecutionContext, error: unknown): Promise<ExecutionState>;
}

export const createExecutionPipeline = (): ExecutionPipeline => {
  const pipeline: ExecutionPipeline = {
  validate: async (context) => ({ status: context.request.id ? 'validated' : 'idle' }),
  buildContext: async (context) => createExecutionContextBuilder().build(context),
  loadMemory: async (context) => {
    const container = context.runtime.getContext().container;
    const memory = container.resolve(MemoryManagerToken) as MemoryManager;
    const subjectId =
      typeof context.metadata?.memorySubjectId === 'string'
        ? context.metadata.memorySubjectId
        : context.request.id;
    try {
      const query =
        typeof context.request.payload?.message === 'string'
          ? context.request.payload.message
          : '';
      const memoryContext = {
        type: 'conversation',
        subjectId,
        collection: 'working',
        ...(typeof context.metadata?.authorization === 'string'
          ? { authorization: context.metadata.authorization }
          : {}),
      } as const;
      const records = query.trim()
        ? await memory.search(query, memoryContext)
        : await memory.recall(memoryContext);
      return {
        ...cloneExecutionContext(context),
        metadata: { ...(context.metadata ?? {}), memory: records },
      };
    } catch {
      return {
        ...cloneExecutionContext(context),
        metadata: { ...(context.metadata ?? {}), memoryUnavailable: true },
      };
    }
  },
  loadKnowledge: async (context) => {
    const container = context.runtime.getContext().container;
    const knowledge = container.resolve(KnowledgeManagerToken) as KnowledgeManager;
    try {
      const message =
        typeof context.request.payload?.message === 'string'
          ? context.request.payload.message
          : safeJson(context.request.payload ?? {});
      const organizationId =
        typeof context.metadata?.nexusOrganizationId === 'string'
          ? context.metadata.nexusOrganizationId
          : undefined;
      const authorization =
        typeof context.metadata?.authorization === 'string'
          ? context.metadata.authorization
          : undefined;
      if (organizationId && authorization && message.trim()) {
        const connectors = container.resolve(ConnectorManagerToken) as ConnectorManager;
        const connector = connectors.get('visa-matrix-backend');
        if (!connector) throw new Error('Visa Matrix knowledge source is unavailable');
        const source = await connector.request(
          {
            action: 'visa-rules.list',
            payload: { search: message.slice(0, 200), page: 1, limit: 5 },
          },
          {
            ...(typeof context.requestId === 'string' ? { requestId: context.requestId } : {}),
            ...(typeof context.correlationId === 'string' ? { correlationId: context.correlationId } : {}),
            authorization,
          },
        );
        const rows = getVisaKnowledgeRows(source.payload?.data);
        for (const row of rows) {
          await knowledge.index(createVisaKnowledgeDocument(row, organizationId));
        }
      }
      const result = await knowledge.retrieve({
        text: message,
        limit: 5,
        ...(organizationId ? { organizationId } : {}),
      });
      return {
        ...cloneExecutionContext(context),
        metadata: result.isSuccess
          ? { ...(context.metadata ?? {}), knowledge: result.value }
          : { ...(context.metadata ?? {}), knowledgeUnavailable: true },
      };
    } catch {
      return {
        ...cloneExecutionContext(context),
        metadata: { ...(context.metadata ?? {}), knowledgeUnavailable: true },
      };
    }
  },
  createPlan: async (context) => {
    const container = context.runtime.getContext().container;
    const memRecords =
      (context.metadata?.memory as readonly MemoryRecord[] | undefined) ?? [];
    const knowledgeDocs =
      (context.metadata?.knowledge as readonly KnowledgeDocument[] | undefined) ?? [];

    const enhancedContext: ExecutionContext = {
      ...cloneExecutionContext(context),
      request: getPlannerRequest(context.request),
      metadata: {
        ...(context.metadata ?? {}),
        memory: memRecords,
        knowledge: knowledgeDocs,
      },
    };

    try {
      const planner = container.resolve(PlannerToken);
      return await planner(enhancedContext);
    } catch {
      const steps = enhancedContext.workflow?.steps?.map((step) => step.id) ?? [];
      if (steps.length === 0) {
        const tools = enhancedContext.selectedTools ?? [];
        const agents = enhancedContext.selectedAgents ?? [];
        return { id: 'plan', steps: [...agents, ...tools] } as ExecutionPlan;
      }
      return { id: 'plan', steps } as ExecutionPlan;
    }
  },
  resolveAgents: async (context) => ({ ...context, selectedAgents: context.selectedAgents ?? [] }),
  resolveTools: async (context) => ({ ...context, selectedTools: context.selectedTools ?? [] }),
  plan: async (context) => pipeline.createPlan(context),
  execute: async (context, plan) => {
    const container = context.runtime.getContext().container;
    const integration = context.request.integration;

    if (integration) {
      const action = integration.request.action;
      const payload = integration.request.payload;
      const metadata = context.request.metadata ?? {};
      const confirmationId =
        typeof metadata.confirmationId === 'string'
          ? metadata.confirmationId
          : undefined;
      const confirmed = metadata.confirmed === true;

      try {
        const toolManager = container.resolve(ToolManagerToken) as ToolManager;
        const discoveredTool = toolManager.discover(action);

        // Registered write actions must use ToolManager so confirmation
        // and write-policy enforcement remain active.
        if (discoveredTool?.kind === 'write') {
          const toolResult = await toolManager.execute(action, {
            requestId: context.requestId ?? context.request.id,
            correlationId:
              context.correlationId ??
              integration.correlationId ??
              context.request.id,
            ...(payload ? { payload } : {}),
            ...(confirmationId ? { confirmationId } : {}),
            ...(confirmed ? { confirmed: true } : {}),
            ...(integration.authorization
              ? { authorization: integration.authorization }
              : {}),
          });

          const resultPayload = {
            ...(toolResult.payload ?? {}),
            ...(toolResult.confirmationRequired
              ? {
                  confirmationRequired: true,
                  ...(toolResult.confirmationId
                    ? { confirmationId: toolResult.confirmationId }
                    : {}),
                }
              : {}),
          };

          return {
            ok: toolResult.ok,
            ...(Object.keys(resultPayload).length > 0
              ? { payload: resultPayload }
              : {}),
            details:
              toolResult.details ??
              (toolResult.ok
                ? 'INTEGRATION_EXECUTION_SUCCEEDED'
                : 'INTEGRATION_EXECUTION_FAILED'),
          };
        }

        // Read integrations continue through ConnectorManager.
        const connectorManager = container.resolve(
          ConnectorManagerToken,
        ) as ConnectorManager;

        const connector = connectorManager.get(integration.connector);

        if (!connector) {
          return {
            ok: false,
            details: 'INTEGRATION_CONNECTOR_NOT_FOUND',
          };
        }

        const response = await connector.request(
          integration.request,
          {
            requestId: context.requestId ?? context.request.id,
            correlationId:
              context.correlationId ??
              integration.correlationId ??
              context.request.id,
            ...(integration.authorization
              ? { authorization: integration.authorization }
              : {}),
          },
        );

        if (!response.ok) {
          return {
            ok: false,
            details: 'INTEGRATION_EXECUTION_FAILED',
          };
        }

        return {
          ok: true,
          ...(response.payload !== undefined
            ? { payload: response.payload }
            : {}),
          details: 'INTEGRATION_EXECUTION_SUCCEEDED',
        };
      } catch (error) {
        return {
          ok: false,
          details: getIntegrationFailureDetails(error),
        };
      }
    }
    const toolManager = container.resolve(ToolManagerToken) as ToolManager;
    const agentManager = container.resolve(AgentManagerToken) as AgentManager;
    const automationManager = container.resolve(AutomationManagerToken);
    const events = container.resolve(EventBusToken) as EventBus<Record<string, unknown>>;

    await publishLifecycle(events, 'execution:start', {
      status: 'started',
      requestId: context.requestId,
      planId: plan.id,
    });

    const steps = context.workflow.steps.length > 0 ? [] : (plan?.steps ?? []);
    let allOk = steps.length > 0
      || (context.selectedAgents?.length ?? 0) > 0
      || (context.selectedTools?.length ?? 0) > 0
      || context.workflow.steps.length > 0;
    if (context.metadata?.memoryUnavailable === true || context.metadata?.knowledgeUnavailable === true) {
      allOk = false;
    }
    let executionDetails: string | undefined;
    let executionPayload: Record<string, unknown> | undefined;

    if (steps.length > 0) {
      // execute each plan step; prefer agent execution, fall back to tool execution
      for (const stepName of steps) {
        try {
          try {
            await publishLifecycle(events, 'execution:step:start', {
              step: stepName,
              requestId: context.requestId,
              planId: plan.id,
            });

            const task: AgentTask = {
              id: `${plan.id}:agent:${stepName}`,
              name: 'execute',
              input: createAgentTaskInput(context),
            };
            const agentContext: AgentContext = {
              ...context.worker,
              profile: { id: stepName, name: stepName, role: 'single' },
            };
            const agentResult = await agentManager.execute(stepName, task, agentContext);
            if (agentResult?.details) executionDetails = agentResult.details;
            if (!agentResult?.ok) {
              throw new Error(agentResult?.details ?? `agent execution failed for ${stepName}`);
            }

            await publishLifecycle(events, 'execution:step:complete', {
              step: stepName,
              kind: 'agent',
              ok: agentResult?.ok ?? false,
              requestId: context.requestId,
              planId: plan.id,
            });
            continue;
          } catch (agentErr) {
            void agentErr;
          }

          // try tool execution
          try {
            const toolResult = await toolManager.execute(stepName, context.tools);
        if (toolResult?.details) {
          executionDetails = toolResult.details;
        }
            if (!toolResult || !toolResult.ok) allOk = false;
            if (toolResult?.details) executionDetails = toolResult.details;
            if (toolResult?.payload) {
              executionPayload = {
                ...(executionPayload ?? {}),
                ...toolResult.payload,
              };
            }
            if (toolResult?.confirmationRequired) {
              executionPayload = {
                ...(executionPayload ?? {}),
                confirmationRequired: true,
                ...(toolResult.confirmationId
                  ? { confirmationId: toolResult.confirmationId }
                  : {}),
              };
            }
            await publishLifecycle(events, 'execution:step:complete', {
              step: stepName,
              kind: 'tool',
              ok: toolResult?.ok ?? false,
              requestId: context.requestId,
              planId: plan.id,
            });
          } catch (toolErr) {
            void toolErr;
            allOk = false;
          }
        } catch (err) {
          void err;
          allOk = false;
        }
      }
    } else {
      // fallback: execute selected agents then selected tools (legacy behavior)
      for (const agentName of context.selectedAgents ?? []) {
        try {
          const task: AgentTask = {
            id: `${plan.id}:agent:${agentName}`,
            name: 'execute',
            input: createAgentTaskInput(context),
          };
          const agentContext: AgentContext = { ...(context.worker ?? {}), profile: { id: agentName, name: agentName, role: 'single' } } as unknown as AgentContext;
          const agentResult = await agentManager.execute(agentName, task, agentContext);
          if (!agentResult.ok) allOk = false;
          if (agentResult.details) executionDetails = agentResult.details;
        } catch (_error) {
          void _error;
          allOk = false;
        }
      }

      for (const toolName of context.selectedTools ?? []) {
        try {
          const toolResult = await toolManager.execute(toolName, context.tools);
          if (!toolResult.ok) allOk = false;
          if (toolResult.details) executionDetails = toolResult.details;
          if (toolResult?.payload) {
            executionPayload = {
              ...(executionPayload ?? {}),
              ...toolResult.payload,
            };
          }
          if (toolResult?.confirmationRequired) {
            executionPayload = {
              ...(executionPayload ?? {}),
              confirmationRequired: true,
              ...(toolResult.confirmationId
                ? { confirmationId: toolResult.confirmationId }
                : {}),
            };
          }
        } catch (_error) {
          void _error;
          allOk = false;
        }
      }
    }

    if (context.workflow.steps.length > 0) {
      try {
        const workflowResult = await automationManager.execute(
          context.workflow,
          { workflowId: context.workflow.id, executionContext: context } as never,
        );
        allOk = allOk && workflowResult.ok;
        await publishLifecycle(events, 'workflow:complete', {
          workflowId: context.workflow.id,
          ok: workflowResult.ok,
          requestId: context.requestId,
          planId: plan.id,
        });
      } catch {
        allOk = false;
        await publishLifecycle(events, 'workflow:failed', {
          workflowId: context.workflow.id,
          requestId: context.requestId,
          planId: plan.id,
        });
      }
    }

    await publishLifecycle(events, 'execution:complete', {
      status: allOk ? 'ok' : 'failed',
      requestId: context.requestId,
      planId: plan.id,
    });

    try {
      const memory = container.resolve(MemoryManagerToken) as MemoryManager;
      const subjectId =
        typeof context.metadata?.memorySubjectId === 'string'
          ? context.metadata.memorySubjectId
          : context.request.id;
      const prompt =
        typeof context.request.payload?.message === 'string'
          ? context.request.payload.message
          : '';
      const safePrompt = prompt
        .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[redacted-email]')
        .replace(/\b(?:passport|passport number|passport no\.?)\s*[:#-]?\s*[A-Z0-9-]{5,20}\b/gi, '[redacted-passport]')
        .replace(/\b(?:aadhaar|aadhar|national id)\s*(?:number|no\.?)?\s*[:#-]?\s*[A-Z0-9-]{6,20}\b/gi, '[redacted-id]')
        .replace(/\b(?:date of birth|birth date|dob)\s*[:#=-]?\s*\d{1,4}[/. -]\d{1,2}[/. -]\d{1,4}\b/gi, '[redacted-date]')
        .replace(/\b(?:\+?\d[\d\s().-]{7,}\d)\b/g, '[redacted-phone]')
        .slice(0, 2_000);
      const record = {
        metadata: {
          id: randomUUID(),
          version: '1',
          type: 'conversation' as MemoryType,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          tags: ['conversation'] as readonly string[],
        },
        content: safeJson({
          message: safePrompt,
        }),
      } as const;
      await memory.store(record, {
        type: 'conversation',
        subjectId,
        collection: 'working',
        ...(typeof context.metadata?.authorization === 'string'
          ? { authorization: context.metadata.authorization }
          : {}),
      });
      if (typeof context.metadata?.authorization === 'string') {
        executionPayload = { ...(executionPayload ?? {}), memoryKey: record.metadata.id };
      }
    } catch {
      allOk = false;
      executionDetails ??= 'execution result could not be persisted to memory';
    }

    return {
      ok: allOk,
      ...(executionPayload ? { payload: executionPayload } : {}),
      ...(executionDetails ? { details: executionDetails } : {}),
    };
  },
  observe: async (_context, _result) => ({ status: 'observed' }),
  audit: async (_context, _result) => ({ status: 'completed' }),
  complete: async (_context, _result) => ({ status: 'completed' }),
  buildResponse: async (_context, result) => ({
  ok: result.ok,
  ...(result.payload ? { payload: result.payload } : {}),
  ...(result.details ? { details: result.details } : {}),
}),
  recover: async (_context, _error) => ({ status: 'recovered' }),
  };

  return pipeline;
};

export interface RequestRouter {
  route(request: ExecutionRequest): Promise<ExecutionContext>;
}

export const createRequestRouter = (): RequestRouter => ({
  route: async (request) => {
    const container = (() => {
      const c = createContainer();
      registerCoreServices(c);

      const runtimeLocal: PlatformRuntime = {
        initialize: async () => undefined,
        configure: async () => undefined,
        build: async () => undefined,
        start: async () => undefined,
        ready: async () => undefined,
        stop: async () => undefined,
        restart: async () => undefined,
        shutdown: async () => undefined,
        getStage: () => 'initialized',
        getContext: () => ({ config: { nodeEnv: 'development', port: 3000, logLevel: 'info' }, logger: { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined, fatal: () => undefined }, container: c }),
      };

      c.register(RuntimeToken, { lifetime: 'singleton', factory: () => runtimeLocal });

      return c;
    })();

    const runtime = container.resolve(RuntimeToken) as PlatformRuntime;
    const memory = container.resolve(MemoryManagerToken) as MemoryManager;
    const knowledge = container.resolve(KnowledgeManagerToken) as KnowledgeManager;
    const events = container.resolve(EventBusToken) as EventBus<Record<string, unknown>>;

    const brainSession = { id: `brain-${request.id}`, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const engines = container.resolve(EngineManagerToken) as EngineManager;
    const plugins = container.resolve(PluginManagerToken) as PluginManager;

    const brain: BrainContext = {
      knowledge,
      memory,
      runtime,
      engines,
      plugins,
      events,
      session: brainSession,
    };

    const workerSession = { id: `session-${request.id}`, startedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const worker: WorkerContext = {
      brain,
      knowledge,
      memory,
      runtime,
      engines,
      plugins,
      events,
      session: workerSession,
    };

    return createExecutionContextBuilder().build({
      request: {
        ...request,
        metadata: request.metadata ?? { source: request.source },
      },
      runtime,
      brain,
      memory,
      knowledge,
      worker,
      workflow: { id: 'workflow', name: 'workflow', steps: [] },
      tools: { requestId: request.id, correlationId: request.id },
    });
  },
});






