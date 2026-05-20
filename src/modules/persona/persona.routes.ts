import { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';
import { listPersonas, createPersona, getPersona, updatePersona, deletePersona } from './persona.service.js';
import { uploadPersonaDocument, listPersonaDocuments, getPersonaDocument, deletePersonaDocument } from './persona-document.service.js';
import { runSkill, listSkills } from '../skills/registry.js';
import type { DistillInput } from '../skills/persona-distiller.js';

export async function personaRoutes(app: FastifyInstance) {
  app.get('/personas', async (_request, reply) => {
    const list = await listPersonas();
    return reply.send(list);
  });

  app.post('/personas', async (request, reply) => {
    const body = request.body as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) return reply.status(400).send({ error: 'name is required' });

    const persona = await createPersona({
      name,
      systemPrompt: typeof body.systemPrompt === 'string' ? body.systemPrompt : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      model: typeof body.model === 'string' ? body.model : undefined,
      temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
      avatar: typeof body.avatar === 'string' ? body.avatar : undefined,
    });
    return reply.status(201).send(persona);
  });

  app.put('/personas/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as Record<string, unknown>;

    const persona = await updatePersona(id, {
      name: typeof body.name === 'string' ? body.name : undefined,
      systemPrompt: typeof body.systemPrompt === 'string' ? body.systemPrompt : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      model: typeof body.model === 'string' ? body.model : undefined,
      temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
      avatar: typeof body.avatar === 'string' ? body.avatar : undefined,
    });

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

  // ─── Skill: distill persona from conversation ───

  app.post('/personas/distill', async (request, reply) => {
    const body = request.body as Record<string, unknown>;
    const conversationId = typeof body.conversationId === 'string' ? body.conversationId : '';
    if (!conversationId) {
      return reply.status(400).send({ error: 'conversationId is required' });
    }

    try {
      const result = await runSkill<DistillInput, any>('persona-distiller', {
        conversationId,
        personaId: typeof body.personaId === 'string' ? body.personaId : undefined,
        personaName: typeof body.personaName === 'string' ? body.personaName : undefined,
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
