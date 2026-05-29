import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { env } from './config/env.js';
import { documentRoutes } from './modules/documents/document.routes.js';
import { chatRoutes } from './modules/chat/chat.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { personaRoutes } from './modules/persona/persona.routes.js';
import { productRoutes } from './modules/product/product.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { authMiddleware } from './modules/auth/auth.middleware.js';

export async function buildApp() {
  const app = Fastify({
    logger: {
      level: env.NODE_ENV === 'production' ? 'info' : 'debug',
    },
  });

  const corsOrigin = env.CORS_ORIGIN === '*'
    ? true
    : env.CORS_ORIGIN.split(',').map(s => s.trim());

  await app.register(cors, {
    origin: corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  await app.register(multipart, {
    limits: {
      fileSize: 50 * 1024 * 1024,
    },
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
  });

  await app.register(authRoutes);
  await app.register(documentRoutes);
  await app.register(chatRoutes);
  await app.register(healthRoutes);
  await app.register(personaRoutes);
  await app.register(productRoutes);

  app.get('/data/avatars/:filename', async (request, reply) => {
    const { filename } = request.params as { filename: string };
    if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      return reply.status(400).send({ error: 'Invalid filename' });
    }
    const filePath = join(process.cwd(), 'data', 'avatars', filename);

    const ext = filename.split('.').pop()?.toLowerCase() || 'png';
    const mimeTypes: Record<string, string> = {
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
      gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
    };

    try {
      const data = await readFile(filePath);
      return reply.header('Content-Type', mimeTypes[ext] || 'image/png').send(data);
    } catch {
      return reply.status(404).send({ error: 'Avatar not found' });
    }
  });

  return app;
}
