import { FastifyInstance, type FastifyReply } from 'fastify';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  isSafeSeedAvatarFilename,
  isSafeSeedPackName,
  resolveSeedAvatarFilePath,
  seedAvatarFilenameCandidates,
} from '../../plugins/db/seed-manifest.js';

const MIME_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};

function getMimeType(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() || 'png';
  return MIME_TYPES[ext] || 'image/png';
}

function isSafeFilename(filename: string): boolean {
  return isSafeSeedAvatarFilename(filename);
}

async function readSeedAvatarFile(
  pack: string,
  filename: string,
): Promise<{ data: Buffer; filename: string } | null> {
  for (const candidate of seedAvatarFilenameCandidates(filename)) {
    try {
      const data = await readFile(resolveSeedAvatarFilePath(pack, candidate));
      return { data, filename: candidate };
    } catch {
      continue;
    }
  }
  return null;
}

async function serveSeedAvatar(
  pack: string,
  filename: string,
  reply: FastifyReply,
): Promise<unknown> {
  const found = await readSeedAvatarFile(pack, filename);
  if (!found) {
    return reply.status(404).send({ error: 'Avatar not found' });
  }

  return reply
    .header('Content-Type', getMimeType(found.filename))
    .header('X-Content-Type-Options', 'nosniff')
    .header('Cache-Control', 'public, max-age=86400')
    .send(found.data);
}

export async function avatarRoutes(app: FastifyInstance) {
  app.get('/persona-avatars/seed/:pack/:filename', async (request, reply) => {
    const { pack, filename } = request.params as { pack: string; filename: string };

    if (!isSafeSeedPackName(pack) || !isSafeSeedAvatarFilename(filename)) {
      return reply.status(400).send({ error: 'Invalid avatar path' });
    }

    return serveSeedAvatar(pack, filename, reply);
  });

  // Legacy flat URLs (/seed/:filename) resolve to the default pack.
  app.get('/persona-avatars/seed/:filename', async (request, reply) => {
    const { filename } = request.params as { filename: string };

    if (!isSafeSeedAvatarFilename(filename)) {
      return reply.status(400).send({ error: 'Invalid filename' });
    }

    return serveSeedAvatar('default', filename, reply);
  });

  app.get('/data/avatars/:filename', async (request, reply) => {
    const { filename } = request.params as { filename: string };

    // Prevent directory traversal
    if (!isSafeFilename(filename)) {
      return reply.status(400).send({ error: 'Invalid filename' });
    }

    const filePath = join(process.cwd(), 'data', 'avatars', filename);
    try {
      const data = await readFile(filePath);
      return reply
        .header('Content-Type', getMimeType(filename))
        .header('X-Content-Type-Options', 'nosniff')
        .send(data);
    } catch {
      return reply.status(404).send({ error: 'Avatar not found' });
    }
  });
}
