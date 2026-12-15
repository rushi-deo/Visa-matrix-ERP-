import type { PlatformRuntime } from '../../runtime/types.js';
import { failure, type Result, success } from '../../shared/result.js';

export type HealthResponse = Readonly<{
  status: 'healthy';
  timestamp: string;
}>;

export interface HealthService {
  getHealth(): Result<HealthResponse>;
  getReadiness(): Result<HealthResponse>;
  getLiveness(): Result<HealthResponse>;
}

export const createHealthService = (runtime?: PlatformRuntime): HealthService => {
  const buildResponse = (): Result<HealthResponse> => {
    const stage = runtime?.getStage();
    if (runtime && stage !== 'ready') {
      return failure(new Error(`NEXUS runtime is ${stage ?? 'unknown'}`));
    }
    return success({
      status: 'healthy',
      timestamp: new Date().toISOString(),
    });
  };

  return {
    getHealth: buildResponse,
    getReadiness: buildResponse,
    getLiveness: () => success({
      status: 'healthy',
      timestamp: new Date().toISOString(),
    }),
  };
};
