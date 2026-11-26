import type { FastifyPluginAsync } from 'fastify';

import type { AppDependencies, BuildAppOptions } from '../../core/types.js';

interface ReadinessCache {
  expiresAt: number;
  statusCode: 200 | 503;
  body: {
    status: 'ok' | 'degraded';
    version: string;
    checks: Record<string, string>;
  };
}

async function probeReadiness(deps: AppDependencies, version: string): Promise<ReadinessCache> {
  const settled = await Promise.allSettled([deps.qdrant.ping(), deps.embedding.probe(), deps.reranker.probe()]);
  const checks: Record<string, string> = {
    api: 'ok',
    qdrant: settled[0]?.status === 'fulfilled' ? 'ok' : 'unavailable',
    embedding: settled[1]?.status === 'fulfilled' ? 'ok' : 'unavailable',
    reranker: settled[2]?.status === 'fulfilled' ? 'ok' : 'unavailable',
  };
  const degraded = Object.values(checks).some((value) => value !== 'ok');
  return {
    expiresAt: 0,
    statusCode: degraded ? 503 : 200,
    body: { status: degraded ? 'degraded' : 'ok', version, checks },
  };
}

export function readyRoutes(options: BuildAppOptions): FastifyPluginAsync {
  let cached: ReadinessCache | undefined;
  let inFlight: Promise<ReadinessCache> | undefined;
  const ttl = options.readyProbeTtlMs ?? 60_000;
  const clock = options.clock ?? Date.now;

  async function readiness(): Promise<ReadinessCache> {
    const now = clock();
    if (cached && now < cached.expiresAt) return cached;
    if (!inFlight) {
      inFlight = probeReadiness(options.deps, options.config.version).then((result) => {
        result.expiresAt = now + ttl;
        cached = result;
        return result;
      }).finally(() => {
        inFlight = undefined;
      });
    }
    return inFlight;
  }

  return async (app) => {
    const health = async () => ({ status: 'ok', version: options.config.version });
    app.get('/health', health);
    app.get('/api/v1/health', health);
    const ready = async (_request: unknown, reply: import('fastify').FastifyReply) => {
      const result = await readiness();
      return reply.code(result.statusCode).send(result.body);
    };
    app.get('/health/ready', ready);
    app.get('/api/v1/health/ready', ready);
  };
}
