import type { Server } from 'node:http';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { getPersistentRuntime, resetPersistentRuntime } from '../src/api/execution.js';
import { createServer } from '../src/server.js';

const originalEnv = process.env;
const originalFetch = globalThis.fetch;

afterEach(async () => {
  process.env = originalEnv;
  globalThis.fetch = originalFetch;
  await resetPersistentRuntime();
});

const listen = async (app: Awaited<ReturnType<typeof createServer>>): Promise<{ server: Server; baseUrl: string }> =>
  await new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Test server address unavailable');
      resolve({ server, baseUrl: `http://127.0.0.1:${address.port}` });
    });
  });

describe('persistent NEXUS runtime and HTTP API', () => {
  it('returns health and readiness from the initialized runtime', async () => {
    process.env = { ...originalEnv, NODE_ENV: 'testing' };
    await resetPersistentRuntime();
    const app = await createServer();
    const { server, baseUrl } = await listen(app);

    try {
      const health = await fetch(`${baseUrl}/health`);
      const ready = await fetch(`${baseUrl}/ready`);
      const live = await fetch(`${baseUrl}/live`);
      expect(health.status).toBe(200);
      expect(ready.status).toBe(200);
      expect(live.status).toBe(200);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('rejects unauthenticated execution requests', async () => {
    process.env = { ...originalEnv, NODE_ENV: 'testing' };
    const app = await createServer();
    const { server, baseUrl } = await listen(app);

    try {
      const response = await fetch(`${baseUrl}/api/v1/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'List customers' }),
      });
      expect(response.status).toBe(401);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('rejects bearer-shaped tokens that fail ERP identity verification', async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'testing',
      VISA_MATRIX_ERP_BASE_URL: 'http://erp.example.test',
      NEXUS_INTERNAL_TOKEN: 'test-internal-token',
    };
    await resetPersistentRuntime();
    const app = await createServer();
    const { server, baseUrl } = await listen(app);
    globalThis.fetch = vi.fn(async (url: string | URL, init?: RequestInit) =>
      String(url).startsWith(baseUrl)
        ? originalFetch(url, init)
        : new Response(JSON.stringify({ success: false }), { status: 401 }),
    ) as typeof fetch;

    try {
      const response = await fetch(`${baseUrl}/api/v1/execute`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer not-a-verified-user-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: 'Please answer this request.' }),
      });

      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({
        success: false,
        error: { code: 'UNAUTHENTICATED' },
      });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('reuses one runtime across multiple executions', async () => {
    process.env = { ...originalEnv, NODE_ENV: 'testing', OPENAI_API_KEY: 'test-key', OPENAI_MODEL: 'gpt-test' };
    await resetPersistentRuntime();
    const first = await getPersistentRuntime();
    const second = await getPersistentRuntime();
    expect(second).toBe(first);

    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ id: 'plan', steps: [] }) }] }],
    }), { status: 200 })) as typeof fetch;

    await expect(resetPersistentRuntime()).resolves.toBeUndefined();
  });
});
