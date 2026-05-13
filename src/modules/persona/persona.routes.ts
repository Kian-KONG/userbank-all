import { FastifyInstance } from 'fastify';
import { listPersonas, createPersona, getPersona, updatePersona, deletePersona } from './persona.service.js';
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
