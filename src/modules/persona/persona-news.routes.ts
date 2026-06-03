import type { FastifyInstance } from 'fastify';
import { env } from '../../config/env.js';
import { getPersona, listAllNewsEnabledPersonas } from './persona.service.js';
import { findPersonaNews, refreshDailyPersonaNews, refreshPersonaNews } from './persona-news.service.js';
import { logtoMiddleware, type LogtoUser } from '../auth/logto.js';

function canAccessPersona(persona: Awaited<ReturnType<typeof getPersona>>, user: LogtoUser): boolean {
  if (!persona) return false;
  if (persona.source === 'seed') return true;
  return persona.groupId === user.orgId;
}

function hasRefreshSecret(request: { headers: Record<string, string | string[] | undefined> }): boolean {
  const expected = env.NEWS_REFRESH_SECRET.trim();
  const value = request.headers['x-news-refresh-secret'];
  const actual = Array.isArray(value) ? value[0] : value;
  return Boolean(expected && actual === expected);
}

export async function personaNewsRoutes(app: FastifyInstance) {
  app.post(
    '/personas/news/daily-refresh',
    async (request, reply) => {
      if (!env.NEWS_REFRESH_SECRET.trim()) {
        return reply.status(503).send({ error: 'News refresh secret is not configured' });
      }
      if (!hasRefreshSecret(request)) {
        return reply.status(401).send({ error: 'Invalid news refresh secret' });
      }

      const personas = await listAllNewsEnabledPersonas();
      const result = await refreshDailyPersonaNews(personas);
      return reply.send(result);
    },
  );

  app.get(
    '/personas/:id/news',
    { preHandler: [logtoMiddleware] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const { user } = request as { user: LogtoUser };

      const persona = await getPersona(id);
      if (!persona) return reply.status(404).send({ error: 'Persona not found' });
      if (!canAccessPersona(persona, user)) return reply.status(403).send({ error: 'Not authorized' });

      try {
        const news = persona.newsEnabled
          ? (await refreshPersonaNews(persona)).news
          : await findPersonaNews(id);
        return reply.send(news);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        request.log.warn({ personaId: id, err: message }, 'persona news refresh failed, returning cached news');
        const cached = await findPersonaNews(id);
        return reply.send(cached);
      }
    },
  );
}
