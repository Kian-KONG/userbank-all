import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { UnauthorizedError } from './errors.js';

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export async function verifyRagSecret(
  request: FastifyRequest,
  _reply: FastifyReply,
  expectedSecret: string,
): Promise<void> {
  if (!expectedSecret) return;
  const supplied = request.headers['x-rag-secret'];
  const candidate = Array.isArray(supplied) ? supplied[0] ?? '' : supplied ?? '';
  if (!timingSafeEqual(digest(candidate), digest(expectedSecret))) {
    throw new UnauthorizedError();
  }
}
