import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { env } from './config/env.js';
import { chatRoutes } from './modules/chat/chat.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { personaRoutes } from './modules/persona/persona.routes.js';
import { productRoutes } from './modules/product/product.routes.js';
import { avatarRoutes } from './modules/avatar/avatar.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { meRoutes } from './modules/auth/me.routes.js';
import { passwordRoutes } from './modules/auth/password.routes.js';
import { signoutRoutes } from './modules/auth/signout.routes.js';
import { contactRoutes } from './modules/contact/contact.routes.js';
import { knowledgeDocumentRoutes } from './modules/knowledge/document.routes.js';

const MULTIPART_MAX_BYTES = 100 * 1024 * 1024;
const MAX_DOCUMENT_UPLOAD_FILES = 20;

export async function buildApp() {
  const app = Fastify({
    logger: {
      level: env.NODE_ENV === 'production' ? 'info' : 'debug',
    },
    bodyLimit: MULTIPART_MAX_BYTES,
  });

  const corsWildcard = env.CORS_ORIGIN.trim() === '*';
  const corsOrigin = corsWildcard
    ? true
    : env.CORS_ORIGIN.split(',').map(s => s.trim());

  await app.register(cors, {
    origin: corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    // Reflecting arbitrary origins with credentials lets any website make
    // cookie-authenticated calls. Wildcard mode stays open but credential-less.
    credentials: !corsWildcard,
  });

  await app.register(multipart, {
    limits: {
      fileSize: MULTIPART_MAX_BYTES,
      files: MAX_DOCUMENT_UPLOAD_FILES,
      parts: MAX_DOCUMENT_UPLOAD_FILES + 10,
      fields: 10,
    },
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
  });

  await app.register(signoutRoutes);
  await app.register(authRoutes);
  await app.register(meRoutes);
  await app.register(passwordRoutes);
  await app.register(chatRoutes);
  await app.register(healthRoutes);
  await app.register(contactRoutes);
  await app.register(personaRoutes);
  await app.register(productRoutes);

  await app.register(avatarRoutes);
  await app.register(knowledgeDocumentRoutes);

  return app;
}
