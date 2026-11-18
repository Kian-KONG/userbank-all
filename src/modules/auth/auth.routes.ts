import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../../config/env.js';
import { auth } from './better-auth.js';

/**
 * Build the auth request URL from a fixed, operator-configured origin.
 * Never trust x-forwarded-host / host headers: better-auth derives callback
 * and redirect URLs from this origin, so a spoofed header could point them
 * at an attacker-controlled host.
 */
export function authBaseUrl(): string {
  const configured = env.BETTER_AUTH_URL.trim() || env.APP_PUBLIC_URL.trim();
  const base = configured || 'http://localhost:3000';
  return base.replace(/\/$/, '');
}

export function requestUrl(request: FastifyRequest): string {
  return new URL(request.url, authBaseUrl()).toString();
}

function toWebHeaders(request: FastifyRequest): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const entry of value) headers.append(key, entry);
      continue;
    }
    headers.set(key, value);
  }
  return headers;
}

async function handleAuthRequest(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const method = request.method.toUpperCase();
  const headers = toWebHeaders(request);
  const hasBody = method !== 'GET' && method !== 'HEAD' && request.body !== undefined && request.body !== null;
  if (hasBody && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }

  const webRequest = new Request(requestUrl(request), {
    method,
    headers,
    body: hasBody ? JSON.stringify(request.body) : undefined,
  });

  const response = await auth.handler(webRequest);
  reply.status(response.status);

  const cookies: string[] = [];
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') {
      cookies.push(value);
      return;
    }
    reply.header(key, value);
  });
  if (cookies.length === 1) {
    reply.header('set-cookie', cookies[0]);
  } else if (cookies.length > 1) {
    reply.header('set-cookie', cookies);
  }

  if (response.body) {
    reply.send(Buffer.from(await response.arrayBuffer()));
    return;
  }
  reply.send();
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  await app.register(async (scope) => {
    scope.route({
      method: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      url: '/',
      handler: handleAuthRequest,
    });
    scope.route({
      method: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      url: '/*',
      handler: handleAuthRequest,
    });
  }, { prefix: '/auth' });
}
