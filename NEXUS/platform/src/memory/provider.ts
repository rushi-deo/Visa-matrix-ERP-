import type {
  MemoryContext,
  MemoryProvider,
  MemoryRecord,
} from './types.js';

export const createMemoryProvider = (): MemoryProvider => {
  const records = new Map<string, MemoryRecord[]>();
  const keyFor = (context: MemoryContext): string =>
    `${context.collection ?? context.type}:${context.subjectId ?? 'shared'}`;

  return {
    name: 'in-memory',
    store: async (record, context) => {
      const key = keyFor(context);
      const existing = records.get(key) ?? [];
      records.set(key, [
        ...existing.filter((entry) => entry.metadata.id !== record.metadata.id),
        record,
      ]);
    },
    recall: async (context) => records.get(keyFor(context)) ?? [],
    forget: async (recordId, context) => {
      const key = keyFor(context);
      records.set(key, (records.get(key) ?? []).filter((record) => record.metadata.id !== recordId));
    },
  };
};
