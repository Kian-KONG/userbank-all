import { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';
import { listPersonas, createPersona, getPersona, updatePersona, deletePersona } from './persona.service.js';
import { uploadPersonaDocument, listPersonaDocuments, getPersonaDocument, deletePersonaDocument } from './persona-document.service.js';
import { runSkill, listSkills } from '../skills/registry.js';
import type { DistillInput, DistillOutput } from '../skills/persona-distiller.js';
import { isOssEnabled, getOssClient } from '../../plugins/oss.js';
import { env } from '../../config/env.js';

const personaBodySchema = {
  type: 'object',
  required: ['name'],
  properties: {
    name: { type: 'string' },
    systemPrompt: { type: 'string' },
    description: { type: 'string' },
    model: { type: 'string' },
    temperature: { type: 'number' },
    avatar: { type: 'string' },
  },
} as const;

const distillBodySchema = {
  type: 'object',
  required: ['conversationId'],
  properties: {
    conversationId: { type: 'string' },
    personaId: { type: 'string' },
    personaName: { type: 'string' },
  },
} as const;

export async function personaRoutes(app: FastifyInstance) {
  app.get('/personas', async (_request, reply) => {
    const list = await listPersonas();
    return reply.send(list);
  });

  app.post('/personas', { schema: { body: personaBodySchema } }, async (request, reply) => {
    const body = request.body as { name: string; systemPrompt?: string; description?: string; model?: string; temperature?: number; avatar?: string };
    const name = body.name.trim();
    if (!name) return reply.status(400).send({ error: 'name is required' });

    const persona = await createPersona(body);
    return reply.status(201).send(persona);
  });

  app.put('/personas/:id', { schema: { body: personaBodySchema } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as { name?: string; systemPrompt?: string; description?: string; model?: string; temperature?: number; avatar?: string };

    const persona = await updatePersona(id, body);
    if (!persona) return reply.status(404).send({ error: 'Persona not found' });
    return reply.send(persona);
  });

  app.delete('/personas/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const deleted = await deletePersona(id);
    if (!deleted) return reply.status(404).send({ error: 'Persona not found' });
    return reply.status(204).send();
  });

  // ─── Persona Documents ───

  app.get('/personas/:id/documents', async (request, reply) => {
    const { id } = request.params as { id: string };
    const docs = await listPersonaDocuments(id);
    return reply.send(docs);
  });

  app.post('/personas/:id/documents/upload', async (request, reply) => {
    const { id } = request.params as { id: string };
    const persona = await getPersona(id);
    if (!persona) return reply.status(404).send({ error: 'Persona not found' });

    const data = await request.file();
    if (!data) return reply.status(400).send({ error: 'No file uploaded' });

    const ext = data.filename.split('.').pop() || 'bin';
    const tmpFile = join(os.tmpdir(), `persona-${randomUUID()}.${ext}`);
    const buffer = await data.toBuffer();
    await writeFile(tmpFile, buffer);

    try {
      const doc = await uploadPersonaDocument(id, data.filename, tmpFile);
      return reply.status(201).send(doc);
    } catch (err) {
      throw err;
    } finally {
      await unlink(tmpFile).catch(() => {});
    }
  });

  app.get('/personas/:id/documents/:docId', async (request, reply) => {
    const { docId } = request.params as { docId: string };
    const doc = await getPersonaDocument(docId);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    return reply.send(doc);
  });

  app.delete('/personas/:id/documents/:docId', async (request, reply) => {
    const { docId } = request.params as { docId: string };
    const deleted = await deletePersonaDocument(docId);
    if (!deleted) return reply.status(404).send({ error: 'Document not found' });
    return reply.status(204).send();
  });

  // ─── Avatar upload ───

  app.post('/personas/:id/avatar', async (request, reply) => {
    const { id } = request.params as { id: string };
    const persona = await getPersona(id);
    if (!persona) return reply.status(404).send({ error: 'Persona not found' });

    const data = await request.file();
    if (!data) return reply.status(400).send({ error: 'No file uploaded' });

    const ext = data.filename.split('.').pop() || 'png';
    const validTypes = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'];
    if (!validTypes.includes(ext.toLowerCase())) {
      return reply.status(400).send({ error: `Invalid image type: ${ext}. Allowed: ${validTypes.join(', ')}` });
    }

    const buffer = await data.toBuffer();
    if (buffer.length > 5 * 1024 * 1024) {
      return reply.status(400).send({ error: 'File too large (max 5MB)' });
    }

    const key = `avatars/${id}-${randomUUID().slice(0, 8)}.${ext}`;

    if (isOssEnabled()) {
      const oss = getOssClient();
      const result = await oss.put(key, buffer);
      const avatarUrl = `https://${env.OSS_BUCKET}.${env.OSS_ENDPOINT}/${key}`;
      await updatePersona(id, { avatar: avatarUrl });
      return reply.send({ avatar: avatarUrl, url: result.url });
    } else {
      const localDir = join(process.cwd(), 'data', 'avatars');
      const { mkdir } = await import('node:fs/promises');
      await mkdir(localDir, { recursive: true });
      const localFile = join(localDir, `${id}.${ext}`);
      await writeFile(localFile, buffer);
      const avatarUrl = `/data/avatars/${id}.${ext}`;
      await updatePersona(id, { avatar: avatarUrl });
      return reply.send({ avatar: avatarUrl });
    }
  });

  // ─── Skill: distill persona from conversation ───

  app.post('/personas/distill', { schema: { body: distillBodySchema } }, async (request, reply) => {
    const body = request.body as { conversationId: string; personaId?: string; personaName?: string };
    const conversationId = body.conversationId;
    if (!conversationId) {
      return reply.status(400).send({ error: 'conversationId is required' });
    }

    try {
      const result = await runSkill<DistillInput, DistillOutput>('persona-distiller', {
        conversationId,
        personaId: body.personaId,
        personaName: body.personaName,
      });
      return reply.send(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return reply.status(400).send({ error: message });
    }
  });

  // ─── Skills list ───

  app.get('/skills', async (_request, reply) => {
    return reply.send(listSkills());
  });
}
