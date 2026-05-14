import { FastifyInstance } from 'fastify';
import { uploadDocument, getTaskStatus, listDocuments, deleteDocument } from './document.service.js';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';

export async function documentRoutes(app: FastifyInstance) {
  app.get('/documents', async (_request, reply) => {
    const docs = await listDocuments();
    return reply.send(docs);
  });

  app.delete('/documents/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const deleted = await deleteDocument(id);
    if (!deleted) return reply.status(404).send({ error: 'Document not found' });
    return reply.status(204).send();
  });

  app.post('/documents/upload', async (request, reply) => {
    const data = await request.file();
    if (!data) {
      return reply.status(400).send({ error: 'No file uploaded' });
    }

    const ext = data.filename.split('.').pop() || 'bin';
    const tmpFile = join(os.tmpdir(), `${randomUUID()}.${ext}`);
    const buffer = await data.toBuffer();
    await writeFile(tmpFile, buffer);

    try {
      const result = await uploadDocument(data.filename, tmpFile);
      return reply.send(result);
    } catch (err) {
      await unlink(tmpFile).catch(() => {});
      throw err;
    }
  });

  app.get('/documents/status/:taskId', async (request, reply) => {
    const { taskId } = request.params as { taskId: string };
    const result = await getTaskStatus(taskId);
    if (!result) {
      return reply.status(404).send({ error: 'Task not found' });
    }
    return reply.send(result);
  });
}
