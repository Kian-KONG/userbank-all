import { FastifyInstance } from 'fastify';
import { listPersonas, createPersona, getPersona, updatePersona, deletePersona } from './persona.service.js';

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
}
