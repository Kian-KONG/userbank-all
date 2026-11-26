import { buildApp } from './app.js';
import { loadConfig } from './core/config.js';
import { createDependencies } from './plugins/dependencies.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const app = await buildApp({ config, deps: createDependencies(config) });
  let closing = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (closing) return;
    closing = true;
    app.log.info({ signal }, 'shutting down');
    await app.close();
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  await app.listen({ host: config.host, port: config.port });
  app.log.info({ port: config.port }, 'userbank-rag-ts started');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
