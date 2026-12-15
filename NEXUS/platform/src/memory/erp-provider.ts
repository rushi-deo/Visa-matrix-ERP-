import type { ConnectorManager } from '../connectors/types.js';
import type { MemoryContext, MemoryProvider, MemoryRecord } from './types.js';

type StoredMemory = Readonly<{
  recordKey: string;
  content: string;
  tags: readonly string[];
  createdAt: string;
}>;

const requireAuthorization = (context: MemoryContext): string => {
  if (!context.authorization?.startsWith('Bearer ')) {
    throw new Error('Authenticated authorization is required for ERP memory access');
  }
  return context.authorization;
};

const getMemoryConnector = (connectors: ConnectorManager) => {
  const connector = connectors.get('visa-matrix-backend');
  if (!connector) throw new Error('Visa Matrix ERP memory connector is unavailable');
  return connector;
};

const parseStoredMemories = (value: unknown): readonly MemoryRecord[] => {
  if (!Array.isArray(value)) throw new Error('Invalid ERP memory response');
  return value.map((entry): MemoryRecord => {
    if (
      !entry ||
      typeof entry !== 'object' ||
      typeof (entry as StoredMemory).recordKey !== 'string' ||
      typeof (entry as StoredMemory).content !== 'string' ||
      !Array.isArray((entry as StoredMemory).tags) ||
      !(entry as StoredMemory).tags.every((tag) => typeof tag === 'string') ||
      typeof (entry as StoredMemory).createdAt !== 'string'
    ) {
      throw new Error('Invalid ERP memory record');
    }
    const stored = entry as StoredMemory;
    return {
      metadata: {
        id: stored.recordKey,
        version: '1',
        type: 'conversation',
        createdAt: stored.createdAt,
        updatedAt: stored.createdAt,
        tags: stored.tags,
      },
      content: stored.content,
    };
  });
};

export const createErpMemoryProvider = (connectors: ConnectorManager): MemoryProvider => ({
  name: 'visa-matrix-erp',
  store: async (record, context) => {
    const response = await getMemoryConnector(connectors).request(
      {
        action: 'memory.store',
        payload: {
          recordKey: record.metadata.id,
          content: record.content,
          tags: record.metadata.tags,
        },
      },
      { authorization: requireAuthorization(context) },
    );
    if (!response.ok) throw new Error('ERP memory write failed');
  },
  recall: async (context) => {
    const response = await getMemoryConnector(connectors).request(
      { action: 'memory.list', payload: {} },
      { authorization: requireAuthorization(context) },
    );
    const envelope = response.payload;
    if (!response.ok || !envelope || !Array.isArray(envelope.data)) {
      throw new Error('ERP memory retrieval failed');
    }
    return parseStoredMemories(envelope.data);
  },
  forget: async (recordId, context) => {
    const response = await getMemoryConnector(connectors).request(
      { action: 'memory.delete', payload: { recordKey: recordId } },
      { authorization: requireAuthorization(context) },
    );
    if (!response.ok) throw new Error('ERP memory deletion failed');
  },
});
