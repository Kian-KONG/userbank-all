import { Queue, Worker, QueueEvents } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../config/env.js';

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
  lazyConnect: true,
  retryStrategy(times) {
    if (times > 3) return null; // stop retrying after 3 attempts
    return Math.min(times * 200, 2000);
  },
});

redis.on('error', (err) => {
  if (process.env.NODE_ENV !== 'production') {
    // Dev: Redis unavailable is expected
    return;
  }
  console.warn('Redis connection error:', err.message);
});

export const indexingQueue = new Queue('indexing', { connection: redis });
export const queueEvents = new QueueEvents('indexing', { connection: redis });

export function createWorker(processor: (job: any) => Promise<void>) {
  return new Worker('indexing', processor, {
    connection: redis,
    concurrency: 1,
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 50 },
  });
}
