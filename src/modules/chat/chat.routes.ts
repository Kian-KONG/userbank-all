import { FastifyInstance } from 'fastify';
import { answer } from './chat.service.js';

export async function chatRoutes(app: FastifyInstance) {
  app.post('/chat', async (request, reply) => {
    const { question } = request.body as { question: string };
    if (!question || typeof question !== 'string') {
      return reply.status(400).send({ error: 'question is required' });
    }

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    try {
      for await (const chunk of answer(question)) {
        reply.raw.write(`data: ${JSON.stringify({ chunk })}\n\n`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      reply.raw.write(`data: ${JSON.stringify({ error: message })}\n\n`);
    } finally {
      reply.raw.end();
    }
  });
}
