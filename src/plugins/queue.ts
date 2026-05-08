import { Queue, Worker, QueueEvents } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../config/env.js';

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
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
