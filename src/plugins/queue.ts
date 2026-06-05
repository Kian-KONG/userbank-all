import { Queue, Worker, QueueEvents } from 'bullmq';
import type { Job } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../config/env.js';

let _connection: Redis | null = null;
let _queue: Queue | null = null;
let _events: QueueEvents | null = null;

function getConnection(): Redis {
  if (!_connection) {
    const redisOptions: import('ioredis').RedisOptions = {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      connectTimeout: 5000,
      retryStrategy(times) {
        if (times > 10) return null;
        return Math.min(times * 200, 2000);
      },
    };
    // Cloud Redis often needs TLS (e.g. Alibaba Cloud Redis)
    if (env.REDIS_TLS) {
      redisOptions.tls = {};
    }
    if (env.REDIS_PASSWORD) {
      redisOptions.password = env.REDIS_PASSWORD;
    }
    _connection = new Redis(env.REDIS_URL, redisOptions);
    _connection.on('error', () => {
      // Errors surfaced via ping() check in server.ts
    });
  }
  return _connection;
}

export function getRedis(): Redis {
  return getConnection();
}

export function getQueue(): Queue {
  if (!_queue) {
    _queue = new Queue('indexing', { connection: getConnection() });
  }
  return _queue;
}

export function getQueueEvents(): QueueEvents {
  if (!_events) {
    _events = new QueueEvents('indexing', { connection: getConnection() });
  }
  return _events;
}

export function createWorker<T = unknown>(processor: (job: Job<T>) => Promise<void>) {
  return new Worker<T>('indexing', processor, {
    connection: getConnection(),
    concurrency: env.INDEXING_CONCURRENCY,
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 50 },
  });
}

export async function disconnectRedis(): Promise<void> {
  try { await _connection?.quit(); } catch { /* */ }
  _connection = null;
  _queue = null;
  _events = null;
}
