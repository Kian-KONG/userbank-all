import { parentPort, workerData } from 'node:worker_threads';

import type { RagConfig } from '../core/config.js';
import { AppError, errorMessage } from '../core/errors.js';
import { TablesService } from './tables.js';

interface WorkerInput {
  operation: 'ingest' | 'query' | 'delete';
  config: RagConfig;
  input: unknown;
}

async function run(): Promise<unknown> {
  const data = workerData as WorkerInput;
  const tables = new TablesService(data.config);
  if (data.operation === 'ingest') {
    return tables.ingest(data.input as Parameters<TablesService['ingest']>[0]);
  }
  if (data.operation === 'query') {
    return tables.query(data.input as Parameters<TablesService['query']>[0]);
  }
  if (data.operation === 'delete') {
    const ids = data.input as { groupId: string; documentId: string };
    return tables.delete(ids.groupId, ids.documentId);
  }
  throw new Error('Unsupported table worker operation');
}

run().then(
  (result) => parentPort?.postMessage({ ok: true, result }),
  (error: unknown) => parentPort?.postMessage({
    ok: false,
    error: {
      name: error instanceof Error ? error.name : 'Error',
      message: errorMessage(error),
      statusCode: error instanceof AppError ? error.statusCode : 500,
    },
  }),
);
