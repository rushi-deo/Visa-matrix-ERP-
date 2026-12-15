import { describe, expect, it } from 'vitest';

import type { ConnectorManager, ConnectorRequest, ConnectorResponse } from '../src/connectors/types.js';
import { createErpMemoryProvider } from '../src/memory/erp-provider.js';

const record = {
  metadata: {
    id: 'request-1:conversation',
    version: '1',
    type: 'conversation' as const,
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z',
    tags: ['conversation'],
  },
  content: '{"message":"Previous billing question"}',
};

describe('ERP-backed NEXUS memory', () => {
  it('survives provider recreation and isolates authenticated principals', async () => {
    const recordsByAuthorization = new Map<string, Map<string, Record<string, unknown>>>();
    const connector = {
      request: async (
        request: ConnectorRequest,
        context: { authorization?: string },
      ): Promise<ConnectorResponse> => {
        const authorization = context.authorization ?? '';
        const records = recordsByAuthorization.get(authorization) ?? new Map();
        recordsByAuthorization.set(authorization, records);

        if (request.action === 'memory.store') {
          const value = request.payload ?? {};
          records.set(String(value.recordKey), {
            recordKey: value.recordKey,
            content: value.content,
            tags: value.tags,
            createdAt: '2026-12-10T00:00:00.000Z',
          });
          return { ok: true, payload: { success: true, data: { stored: true } } };
        }

        if (request.action === 'memory.list') {
          return { ok: true, payload: { success: true, data: [...records.values()] } };
        }

        return { ok: true, payload: { success: true, data: { deleted: records.delete(String(request.payload?.recordKey)) } } };
      },
    };
    const manager = {
      get: (name: string) => name === 'visa-matrix-backend' ? connector : undefined,
    } as unknown as ConnectorManager;

    const firstProvider = createErpMemoryProvider(manager);
    await firstProvider.store(record, { type: 'conversation', authorization: 'Bearer user-a' });

    const afterRestart = createErpMemoryProvider(manager);
    await expect(afterRestart.recall({
      type: 'conversation',
      authorization: 'Bearer user-a',
    })).resolves.toEqual([record]);
    await expect(afterRestart.recall({
      type: 'conversation',
      authorization: 'Bearer user-b',
    })).resolves.toEqual([]);
  });

  it('requires an authenticated bearer token and rejects malformed stored records', async () => {
    const connector = {
      request: async () => ({ ok: true, payload: { success: true, data: [{ content: 'invalid' }] } }),
    };
    const manager = {
      get: () => connector,
    } as unknown as ConnectorManager;
    const provider = createErpMemoryProvider(manager);

    await expect(provider.recall({ type: 'conversation' })).rejects.toThrow(
      'Authenticated authorization is required',
    );
    await expect(provider.recall({
      type: 'conversation',
      authorization: 'Bearer user-a',
    })).rejects.toThrow('Invalid ERP memory record');
  });
});
