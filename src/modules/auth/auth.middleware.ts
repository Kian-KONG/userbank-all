import { FastifyRequest, FastifyReply } from 'fastify';
import * as jose from 'jose';
import { env } from '../../config/env.js';
import { getUserGroupIds } from './auth.service.js';

export interface AuthUser {
  id: string;
  email: string;
  groupIds: string[];
  activeGroupId: string | null;
  role: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser;
  }
}

function getSecretBytes(): Uint8Array {
  return new TextEncoder().encode(env.JWT_SECRET);
}

export async function generateJWT(user: { id: string; email: string; role: string; activeGroupId: string | null }): Promise<string> {
  const groupIds = await getUserGroupIds(user.id);
  return new jose.SignJWT({
    sub: user.id,
    email: user.email,
    groupIds,
    activeGroupId: user.activeGroupId,
    role: user.role,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(getSecretBytes());
}

export async function verifyJWT(token: string): Promise<AuthUser> {
  const { payload } = await jose.jwtVerify(token, getSecretBytes());
  return {
    id: payload.sub!,
    email: payload.email as string,
    groupIds: (payload.groupIds as string[]) ?? [],
    activeGroupId: (payload.activeGroupId as string) ?? null,
    role: payload.role as string,
  };
}

export async function authMiddleware(request: FastifyRequest, reply: FastifyReply) {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return reply.status(401).send({ error: 'Missing authorization token' });
  }

  try {
    const token = header.slice(7);
    request.user = await verifyJWT(token);
  } catch {
    return reply.status(401).send({ error: 'Invalid or expired token' });
  }
}
