import { buildApp } from './app.js';
import { initDB } from './plugins/db.js';
import { env } from './config/env.js';
import { startIndexingWorker } from './modules/indexing/indexing.worker.js';
import { ensureCollection } from './modules/indexing/vectorStore.client.js';

async function main() {
  await initDB();
  await ensureCollection();

  const app = await buildApp();

  const worker = startIndexingWorker();

  const address = await app.listen({ port: env.PORT, host: env.HOST });
  console.log(`Server listening on ${address}`);

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down...`);
    await worker.close();
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
