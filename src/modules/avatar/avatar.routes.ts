import { FastifyInstance } from 'fastify';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { env } from '../../config/env.js';
import { isOssEnabled, getOssClient } from '../../plugins/oss.js';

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

export async function avatarRoutes(app: FastifyInstance) {
  app.get('/data/avatars/:filename', async (request, reply) => {
    const { filename } = request.params as { filename: string };

    // Prevent directory traversal
    if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      return reply.status(400).send({ error: 'Invalid filename' });
    }

    // Serve from OSS when configured
    if (env.AVATAR_STORAGE === 'oss' && isOssEnabled()) {
      try {
        const ossKey = env.OSS_AVATAR_PATH_PREFIX + filename;
        const ossUrl = getOssClient().signatureUrl(ossKey, { expires: 60 });
        return reply.redirect(ossUrl as string);
      } catch {
        return reply.status(404).send({ error: 'Avatar not found' });
      }
    }

    // Fallback: serve from local filesystem
    const filePath = join(process.cwd(), 'data', 'avatars', filename);
    try {
      const data = await readFile(filePath);
      return reply.header('Content-Type', getMimeType(filename)).send(data);
    } catch {
      return reply.status(404).send({ error: 'Avatar not found' });
    }
  });
}
