import type { IntegrationExecutionRequest } from '../connectors/types.js';
import { createRequestCoordinator } from '../orchestration/manager.js';
import { createExecutionPipeline } from '../orchestration/pipeline.js';
import type { ExecutionPlan, ExecutionRequest } from '../orchestration/types.js';
import { createBootstrap } from '../runtime/bootstrap.js';
import type { PlatformRuntime } from '../runtime/types.js';

export type NexusRequest = Readonly<{
  id?: string;
  correlationId?: string;
  message: string;
  payload?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  authorization?: string;
  confirmationId?: string;
  confirmed?: boolean;
  integration?: IntegrationExecutionRequest;
}>;

export type NexusResponse = Readonly<{
  ok: boolean;
  requestId: string;
  plan?: ExecutionPlan;
  result?: unknown;
  sources?: readonly Readonly<{ id: string; title: string; source?: string }>[];
  error?: Readonly<{ message: string }>;
}>;

const isValidRequest = (request: NexusRequest): boolean =>
  typeof request?.message === 'string' && request.message.trim().length > 0;

let runtimePromise: Promise<PlatformRuntime> | undefined;

export const getPersistentRuntime = (): Promise<PlatformRuntime> => {
  if (!runtimePromise) {
    runtimePromise = createBootstrap().bootstrap();
  }
  return runtimePromise;
};

export const resetPersistentRuntime = async (): Promise<void> => {
  if (runtimePromise) {
    const runtime = await runtimePromise;
    await runtime.shutdown();
  }
  runtimePromise = undefined;
};

export const executeNexusRequest = async (request: NexusRequest): Promise<NexusResponse> => {
  const requestId = typeof request?.id === 'string' && request.id.trim().length > 0
    ? request.id
    : crypto.randomUUID();

  if (!isValidRequest(request)) {
    return { ok: false, requestId, error: { message: 'message is required' } };
  }

  const correlationId = request.correlationId ?? request.integration?.correlationId;
  const executionRequest: ExecutionRequest = {
    id: requestId,
    ...(correlationId ? { correlationId } : {}),
    source: 'api',
    payload: request.payload ?? { message: request.message },
    ...(request.integration ? { integration: request.integration } : {}),
    metadata: {
      ...(request.metadata ?? {}),
      ...(request.authorization ? { authorization: request.authorization } : {}),
      ...(request.confirmationId ? { confirmationId: request.confirmationId } : {}),
      ...(request.confirmed === true ? { confirmed: true } : {}),
    },
  };

  try {
    const runtime = await getPersistentRuntime();
    const context = await createRequestCoordinator(runtime.getContext().container).route(executionRequest);
    const pipeline = createExecutionPipeline();
    const builtContext = await pipeline.buildContext(context);
    await pipeline.validate(builtContext);
    const memoryContext = await pipeline.loadMemory(builtContext);
    const knowledgeContext = await pipeline.loadKnowledge(memoryContext);
    const plan = await pipeline.createPlan(knowledgeContext);
    const agentsContext = await pipeline.resolveAgents(knowledgeContext);
    const toolsContext = await pipeline.resolveTools(agentsContext);
    const result = await pipeline.execute(toolsContext, plan);
    await pipeline.observe(toolsContext, result);
    await pipeline.audit(toolsContext, result);
    await pipeline.complete(toolsContext, result);

    return {
      ok: result.ok,
      requestId,
      plan,
      result,
      sources: ((knowledgeContext.metadata?.knowledge as readonly {
        metadata: { id: string; source?: string };
        title: string;
      }[] | undefined) ?? []).map((document) => ({
        id: document.metadata.id,
        title: document.title,
        ...(document.metadata.source ? { source: document.metadata.source } : {}),
      })),
    };
  } catch (error) {
    return {
      ok: false,
      requestId,
      error: { message: error instanceof Error ? error.message : 'NEXUS execution failed' },
    };
  }
};
