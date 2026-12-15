import { createHash, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import express, { type Application, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';

import { executeNexusRequest, getPersistentRuntime, resetPersistentRuntime } from './api/execution.js';
import { createHealthRoutes } from './api/health/routes.js';
import { createHealthService } from './api/health/service.js';
import { createPlatformConfig } from './config/service.js';
import { ConnectorManagerToken, MemoryManagerToken } from './infrastructure/container/service-tokens.js';
import type { MemoryManager } from './memory/types.js';
import type { PlatformRuntime } from './runtime/types.js';

const executionSchema = z.object({
  id: z.string().trim().min(1).max(200).optional(),
  correlationId: z.string().trim().min(1).max(200).optional(),
  message: z.string().trim().min(1).max(20_000),
  payload: z.record(z.string(), z.unknown()).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  confirmationId: z.string().uuid().optional(),
  confirmed: z.boolean().optional(),
  integration: z.object({
    connector: z.literal('visa-matrix-backend'),
    request: z.object({
      action: z.string().trim().min(1).max(100),
      payload: z.record(z.string(), z.unknown()).optional(),
    }).strict(),
    correlationId: z.string().trim().min(1).max(200).optional(),
  }).strict().optional(),
}).strict();

const bearerToken = (request: Request): string | undefined => {
  const header = request.header('authorization');
  if (!header) return undefined;
  const match = /^Bearer ([A-Za-z0-9._~+/=-]+)$/.exec(header.trim());
  return match?.[1];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const authenticate = (request: Request, response: Response, next: NextFunction): void => {
  const token = bearerToken(request);
  if (!token) {
    response.status(401).json({
      success: false,
      error: { code: 'UNAUTHENTICATED', message: 'A valid Bearer token is required.' },
    });
    return;
  }
  next();
};

const resolveIdentity = async (
  runtime: PlatformRuntime,
  authorization: string,
  requestId: string,
  correlationId: string,
): Promise<Readonly<{ userId: string; organizationId: string }>> => {
  const connectors = runtime.getContext().container.resolve(ConnectorManagerToken);
  const connector = connectors.get('visa-matrix-backend');
  if (!connector) throw new Error('ERP identity service is unavailable');
  const response = await connector.request(
    { action: 'identity.get', payload: {} },
    { authorization, requestId, correlationId },
  );
  const identity = response.payload?.data;
  if (
    !response.ok ||
    !isRecord(identity) ||
    typeof identity.userId !== 'string' ||
    typeof identity.organizationId !== 'string'
  ) {
    throw new Error('ERP identity service returned an invalid response');
  }
  return { userId: identity.userId, organizationId: identity.organizationId };
};

const respondIdentityFailure = (response: Response, error: unknown): void => {
  const errorStatus =
    error && typeof error === 'object' && 'status' in error
      ? error.status
      : undefined;
  const status = errorStatus === 401 ? 401 : errorStatus === 403 ? 403 : 502;
  response.status(status).json({
    success: false,
    error: {
      code: status === 401 ? 'UNAUTHENTICATED' : status === 403 ? 'FORBIDDEN' : 'ERP_IDENTITY_UNAVAILABLE',
      message: status === 401
        ? 'The bearer token is invalid or expired.'
        : status === 403
          ? 'The authenticated user has no authorized organization context.'
          : 'Visa Matrix identity verification is unavailable.',
    },
  });
};

export const createServer = async (): Promise<Application> => {
  const runtime = await getPersistentRuntime();
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.use(createHealthRoutes(createHealthService(runtime)));

  app.post('/api/v1/execute', authenticate, async (request, response) => {
    const parsed = executionSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid execution request.',
          details: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), code: issue.code })),
        },
      });
      return;
    }

    const authorization = request.header('authorization') as string;
    const correlationId =
      parsed.data.correlationId ??
      request.header('x-correlation-id') ??
      randomUUID();
    let identity: Readonly<{ userId: string; organizationId: string }>;
    try {
      identity = await resolveIdentity(runtime, authorization, parsed.data.id ?? randomUUID(), correlationId);
    } catch (error) {
      respondIdentityFailure(response, error);
      return;
    }
    const memorySubjectId = createHash('sha256')
      .update(`${identity.organizationId}:${identity.userId}`)
      .digest('hex');
    const integration = parsed.data.integration
      ? {
          connector: parsed.data.integration.connector,
          request: {
            action: parsed.data.integration.request.action,
            ...(parsed.data.integration.request.payload
              ? { payload: parsed.data.integration.request.payload }
              : {}),
          },
          authorization,
          correlationId,
        }
      : undefined;

    const result = await executeNexusRequest({
      ...(parsed.data.id ? { id: parsed.data.id } : {}),
      message: parsed.data.message,
      ...(parsed.data.payload ? { payload: parsed.data.payload } : {}),
      ...(parsed.data.confirmationId ? { confirmationId: parsed.data.confirmationId } : {}),
      ...(parsed.data.confirmed === true ? { confirmed: true } : {}),
      ...(integration ? { integration } : {}),
      correlationId,
      authorization,
      metadata: {
        ...(parsed.data.metadata ?? {}),
        memorySubjectId,
        nexusAuthenticatedUserId: identity.userId,
        nexusOrganizationId: identity.organizationId,
      },
    });

    response.status(result.ok ? 200 : 422).json({
      success: result.ok,
      requestId: result.requestId,
      ...(result.plan ? { plan: result.plan } : {}),
      ...(result.result !== undefined ? { result: result.result } : {}),
      ...(result.sources?.length ? { sources: result.sources } : {}),
      ...(result.error ? { error: { code: 'EXECUTION_FAILED', ...result.error } } : {}),
    });
  });

  app.delete('/api/v1/memory/:memoryKey', authenticate, async (request, response) => {
    const authorization = request.header('authorization') as string;
    const memoryKey = z.string().trim().min(1).max(200).safeParse(request.params.memoryKey);
    if (!memoryKey.success) {
      response.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid memory key.' },
      });
      return;
    }

    const correlationId = request.header('x-correlation-id') ?? randomUUID();
    try {
      const identity = await resolveIdentity(runtime, authorization, randomUUID(), correlationId);
      const memory = runtime.getContext().container.resolve(MemoryManagerToken) as MemoryManager;
      await memory.forget(memoryKey.data, {
        type: 'conversation',
        collection: 'working',
        subjectId: createHash('sha256')
          .update(`${identity.organizationId}:${identity.userId}`)
          .digest('hex'),
        authorization,
      });
      response.status(204).end();
    } catch (error) {
      respondIdentityFailure(response, error);
    }
  });

  app.use((_request, response) => {
    response.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Route not found.' },
    });
  });

  return app;
};

let httpServer: Server | undefined;

const shutdown = async (signal: string): Promise<void> => {
  console.log(`NEXUS received ${signal}; shutting down`);
  if (httpServer) {
    await new Promise<void>((resolve, reject) => {
      httpServer?.close((error) => error ? reject(error) : resolve());
    });
  }
  await resetPersistentRuntime();
  process.exitCode = 0;
};

export const startServer = async (): Promise<Server> => {
  const config = createPlatformConfig();
  const app = await createServer();
  httpServer = app.listen(config.port);

  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  return httpServer;
};

const isDirectEntry = process.argv[1]
  ? pathToFileURL(resolve(process.argv[1])).href === import.meta.url
  : false;

if (isDirectEntry) {
  void startServer();
}
