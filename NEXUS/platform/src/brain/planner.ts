import type { ExecutionContext, ExecutionPlan } from '../orchestration/types.js';
import type { ProviderManager, ProviderRequest } from '../providers/types.js';
import type { ToolManager } from '../tools/types.js';

const plannerModel = {
  name: 'brain-planner',
  version: '1.0',
  capabilities: {
    streaming: false,
    vision: false,
    tools: false,
    structuredOutput: true,
  },
} as const;

const ensurePlanShape = (value: unknown): ExecutionPlan => {
  if (!value || typeof value !== 'object') {
    throw new Error('planner: invalid output');
  }

  const candidate = value as { id?: unknown; steps?: unknown };
  const id = typeof candidate.id === 'string' && candidate.id.trim().length > 0 ? candidate.id : 'plan';
  if (!Array.isArray(candidate.steps) || !candidate.steps.every((step) => typeof step === 'string' && step.trim().length > 0)) {
    throw new Error('planner: invalid output');
  }

  return {
    id,
    steps: candidate.steps.map((step) => step.trim()),
  };
};

export const createBrainPlanner = (manager: ProviderManager, _toolManager?: ToolManager) => {
  return async (context: ExecutionContext): Promise<ExecutionPlan> => {
    const provider = typeof context.metadata?.provider === 'string'
      ? context.metadata.provider
      : undefined;
    const request: ProviderRequest = {
      model: plannerModel,
      input: JSON.stringify({
        request: context.request,
        ...(provider ? { metadata: { provider } } : {}),
        memory: context.metadata?.memory ?? [],
        knowledge: context.metadata?.knowledge ?? [],
      }),
    };

    let providerError: unknown;
    let response;
    const preferredName = provider;

    try {
      const provider = preferredName
        ? manager.get(preferredName)
        : undefined;
      if (preferredName && !provider) {
        throw new Error(`Unknown provider: ${preferredName}`);
      }
      response = await (provider ?? manager.select(request)).request(request);
    } catch (error) {
      providerError = error;
      const fallback =
        preferredName === 'openai'
          ? manager.get('anthropic')
          : preferredName === 'anthropic'
            ? manager.get('openai')
            : manager.get('openai') ?? manager.get('anthropic');
      if (fallback) {
        try {
          response = await fallback.request(request);
        } catch (fallbackError) {
          providerError = fallbackError;
        }
      }
    }

    if (!response?.ok || !response.output) {
      throw providerError instanceof Error
        ? new Error(`planner: provider failed: ${providerError.message}`)
        : new Error('planner: provider failed');
    }

    try {
      return ensurePlanShape(JSON.parse(response.output));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'unknown error';
      throw new Error(`planner: parse failed: ${message}`);
    }
  };
};

export default createBrainPlanner;

