import { FastifyInstance } from 'fastify';
import { answer } from './chat.service.js';

export async function chatRoutes(app: FastifyInstance) {
  app.post('/chat', async (request, reply) => {
    const { question } = request.body as { question: string };
    if (!question || typeof question !== 'string') {
      return reply.status(400).send({ error: 'question is required' });
    }

    const raw = reply.raw;
    let destroyed = false;

    raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    let result: { stream: ReadableStream<string>; abort: () => void } | null = null;
    let reader: ReadableStreamDefaultReader<string> | null = null;

    const onClose = () => {
      destroyed = true;
      reader?.cancel().catch(() => {});
      result?.abort();
    };

    raw.on('close', onClose);

    try {
      result = await answer(question);
      reader = result.stream.getReader();

      while (true) {
        const { done, value } = await reader.read();
        if (done || destroyed) break;

        raw.write(`data: ${JSON.stringify({ chunk: value })}\n\n`);
      }

      if (!destroyed) {
        raw.write('data: [DONE]\n\n');
      }
    } catch (err) {
      if (!destroyed) {
        const message = err instanceof Error ? err.message : String(err);
        try {
          raw.write(`event: error\ndata: ${JSON.stringify({ error: message })}\n\n`);
        } catch { /* ignore write errors after close */ }
      }
    } finally {
      raw.removeListener('close', onClose);
      result?.abort();
      reader?.cancel().catch(() => {});
      if (!destroyed) {
        try { raw.end(); } catch { /* already closed */ }
      }
    }
  });
}
