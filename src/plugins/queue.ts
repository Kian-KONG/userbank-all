import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../config/env.js';

let _connection: Redis | null = null;
const _queues = new Map<string, Queue>();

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

export function getQueue(name = 'indexing'): Queue {
  let queue = _queues.get(name);
  if (!queue) {
    queue = new Queue(name, { connection: getConnection() });
    _queues.set(name, queue);
  }
  return queue;
}

export async function disconnectRedis(): Promise<void> {
  for (const queue of _queues.values()) {
    try { await queue.close(); } catch { /* */ }
  }
  _queues.clear();
  try { await _connection?.quit(); } catch { /* */ }
  _connection = null;
}
