import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { env } from './config/env.js';
import { documentRoutes } from './modules/documents/document.routes.js';
import { chatRoutes } from './modules/chat/chat.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { personaRoutes } from './modules/persona/persona.routes.js';
import { personaNewsRoutes } from './modules/persona/persona-news.routes.js';
import { productRoutes } from './modules/product/product.routes.js';
import { avatarRoutes } from './modules/avatar/avatar.routes.js';
import { devAuthRoutes } from './modules/auth/dev-auth.routes.js';
import { meRoutes } from './modules/auth/me.routes.js';
import { signoutRoutes } from './modules/auth/signout.routes.js';
import { contactRoutes } from './modules/contact/contact.routes.js';
import { knowledgeV2DocumentRoutes } from './modules/knowledge-v2/document.routes.js';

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

  await app.register(devAuthRoutes);
  await app.register(signoutRoutes);
  await app.register(meRoutes);
  await app.register(documentRoutes);
  await app.register(chatRoutes);
  await app.register(healthRoutes);
  await app.register(contactRoutes);
  await app.register(personaRoutes);
  await app.register(personaNewsRoutes);
  await app.register(productRoutes);

  await app.register(avatarRoutes);
  await app.register(knowledgeV2DocumentRoutes);

  return app;
}
