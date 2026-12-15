import type {
  MemoryContext,
  MemoryManager,
  MemoryProvider,
  MemoryRecord,
  MemoryRegistry,
  MemorySnapshot,
} from './types.js';

export const createMemoryRegistry = (): MemoryRegistry => {
  const providers = new Map<string, MemoryProvider>();

  return {
    register: (name, provider) => {
      providers.set(name, provider);
    },
    get: (name) => providers.get(name),
  };
};

export const createMemoryManager = (registry: MemoryRegistry = createMemoryRegistry()): MemoryManager => ({
  register: (name, provider) => {
    registry.register(name, provider);
  },
  store: async (record: MemoryRecord, context: MemoryContext) => {
    const provider = registry.get(context.collection ?? record.metadata.id);
    if (provider) await provider.store(record, context);
  },
  recall: async (context: MemoryContext) => {
    const provider = registry.get(context.collection ?? context.type);
    return provider ? provider.recall(context) : [];
  },
  search: async (query: string, context: MemoryContext) => {
    const provider = registry.get(context.collection ?? context.type);
    if (!provider) return [];

    const terms = [...new Set(query.toLowerCase().match(/[a-z0-9]+/g) ?? [])];
    if (terms.length === 0) return [];
    return (await provider.recall(context))
      .map((record) => ({
        record,
        score: terms.reduce(
          (score, term) => score + (record.content.toLowerCase().includes(term) ? 1 : 0),
          0,
        ),
      }))
      .filter(({ score }) => score > 0)
      .sort((left, right) => right.score - left.score)
      .map(({ record }) => record);
  },
  archive: async (_recordId: string) => undefined,
  summarize: async (_context: MemoryContext) => '',
  forget: async (recordId: string, context?: MemoryContext) => {
    if (context) {
      const provider = registry.get(context.collection ?? context.type);
      if (!provider?.forget) {
        throw new Error(`Memory deletion is not supported by provider: ${context.collection ?? context.type}`);
      }
      await provider.forget(recordId, context);
      return;
    }
    throw new Error('Memory deletion requires an authenticated context');
  },
  expire: async (_recordId: string) => undefined,
  restore: async (_snapshot: MemorySnapshot) => undefined,
  version: async (_recordId: string) => [],
});
