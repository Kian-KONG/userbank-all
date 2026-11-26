import { Worker } from 'node:worker_threads';

import type { RagConfig } from '../core/config.js';
import { AppError } from '../core/errors.js';
import type { TableIngestResult, TableQueryResult, TablesClient } from '../core/types.js';

interface WorkerMessage {
  ok: boolean;
  result?: unknown;
  error?: {
    message?: string;
    statusCode?: number;
  };
}

function workerUrl(): URL {
  const extension = import.meta.url.endsWith('.ts') ? '.ts' : '.js';
  return new URL('./tables-worker-thread' + extension, import.meta.url);
}

function runTableTask<T>(config: RagConfig, operation: string, input: unknown): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const worker = new Worker(workerUrl(), {
      workerData: { operation, config, input },
      ...(import.meta.url.endsWith('.ts') ? { execArgv: ['--import', 'tsx'] } : {}),
    });
    let settled = false;
    worker.once('message', (message: WorkerMessage) => {
      settled = true;
      if (message.ok) {
        resolve(message.result as T);
        return;
      }
      reject(new AppError(message.error?.message ?? 'table operation failed', message.error?.statusCode ?? 500));
    });
    worker.once('error', (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
    worker.once('exit', (code) => {
      if (settled || code === 0) return;
      settled = true;
      reject(new Error(`table worker exited with code ${code}`));
    });
  });
}

export class TablesWorkerService implements TablesClient {
  constructor(private readonly config: RagConfig) {}

  ingest(input: Parameters<TablesClient['ingest']>[0]): Promise<TableIngestResult> {
    return runTableTask(this.config, 'ingest', input);
  }

  query(input: Parameters<TablesClient['query']>[0]): Promise<TableQueryResult> {
    return runTableTask(this.config, 'query', input);
  }

  delete(groupId: string, documentId: string): Promise<number> {
    return runTableTask(this.config, 'delete', { groupId, documentId });
  }
}
