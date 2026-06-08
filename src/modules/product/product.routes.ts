import { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';
import { uploadMedia, analyzeProduct } from './product.service.js';
import { getPersona } from '../persona/persona.service.js';
import { createConversation, getConversation, saveMessage, updateConversationPersona } from '../chat/context.js';
import { normalizeMessages, writeSSE } from '../chat/helpers.js';
import { isOssEnabled, getOssClient } from '../../plugins/oss.js';
import { getReplyStyle } from '../chat/reply-styles.service.js';
import { listProjects, getProject, createProject, updateProject, deleteProject } from './product-project.service.js';
import { parse } from 'csv-parse/sync';
import { env } from '../../config/env.js';
import { logtoMiddleware } from '../auth/logto.js';
import type { LogtoUser } from '../auth/logto.js';
import { pool } from '../../plugins/db.js';
import { ensureOrgSeeded } from '../../plugins/db/org-seeding.js';
import { requireOrgId, hasGroupAccess } from '../auth/guards.js';
import {
  finalizeEvaluation,
  parseEvaluationFromLlm,
  PRODUCT_EVAL_JSON_INSTRUCTION,
} from './evaluation.js';

const chatBodySchema = {
  type: 'object',
  required: ['messages'],
  properties: {
    messages: { type: 'array', minItems: 1 },
    conversationId: { type: 'string' },
    personaId: { type: 'string' },
  },
} as const;

function canReadProject(project: Awaited<ReturnType<typeof getProject>>, orgId: string): boolean {
  if (!project) return false;
  return hasGroupAccess(project.groupId, orgId);
}

function canWriteProject(project: Awaited<ReturnType<typeof getProject>>, orgId: string): boolean {
  if (!project) return false;
  if (project.source === 'seed') return false;
  return hasGroupAccess(project.groupId, orgId);
}

export async function productRoutes(app: FastifyInstance) {
  app.get('/media/:filename', async (request, reply) => {
    const { filename } = request.params as { filename: string };
    if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      return reply.status(400).send({ error: 'Invalid filename' });
    }

    if (isOssEnabled()) {
      const url = getOssClient().signatureUrl(`media/${filename}`, { expires: 3600 });
      return reply.redirect(url, 302);
    }

    const { readFile } = await import('node:fs/promises');
    const mediaPath = join(process.cwd(), 'data', 'media', filename);
    try {
      const data = await readFile(mediaPath);
      const ext = filename.split('.').pop()?.toLowerCase() || '';
      const mime = ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'gif' ? 'image/gif' : ext === 'webp' ? 'image/webp' : ext === 'pdf' ? 'application/pdf' : 'application/octet-stream';
      return reply.header('Content-Type', mime).send(data);
    } catch {
      return reply.status(404).send({ error: 'Media not found' });
    }
  });

  app.post('/product/media/upload', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const data = await request.file();
    if (!data) return reply.status(400).send({ error: 'No file uploaded' });

    const ext = data.filename.split('.').pop() || 'bin';
    const tmpFile = join(os.tmpdir(), `${randomUUID()}.${ext}`);
    const buffer = await data.toBuffer();
    await writeFile(tmpFile, buffer);

    try {
      const result = await uploadMedia(data.filename, tmpFile);
      return reply.send(result);
    } catch (err) {
      throw err;
    } finally {
      await unlink(tmpFile).catch(() => {});
    }
  });

  app.post('/product/chat', { preHandler: [logtoMiddleware], schema: { body: chatBodySchema } }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const body = request.body as { messages: unknown[]; conversationId?: string; personaId?: string };

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return reply.status(400).send({ error: 'messages array is required' });
    }

    const newMessages = normalizeMessages(body as Record<string, unknown>);

    let conversationId = body.conversationId || '';
    let conversation: Awaited<ReturnType<typeof getConversation>> = null;

    if (conversationId) {
      conversation = await getConversation(conversationId);
      if (!conversation) {
        return reply.status(404).send({ error: 'Conversation not found' });
      }
      if (!hasGroupAccess(conversation.groupId, orgId)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
    }

    let personaSystemPrompt: string | undefined;
    const requestedPersonaId = body.personaId || null;
    if (requestedPersonaId) {
      const persona = await getPersona(requestedPersonaId);
      if (!persona) {
        return reply.status(404).send({ error: 'Persona not found' });
      }
      if (!hasGroupAccess(persona.groupId, orgId)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
      personaSystemPrompt = persona.systemPrompt || undefined;
    }

    if (!conversationId) {
      const firstMsg = newMessages.find(m => m.role === 'user');
      const title = typeof firstMsg?.content === 'string' ? firstMsg.content.slice(0, 80) : 'Product chat';
      const conv = await createConversation(title, requestedPersonaId ?? undefined, orgId);
      conversationId = conv.id;
      conversation = conv;
    }

    if (requestedPersonaId && conversation && requestedPersonaId !== conversation.personaId) {
      await updateConversationPersona(conversationId, requestedPersonaId);
    }

    if (!personaSystemPrompt && conversation?.personaId) {
      const conversationPersona = await getPersona(conversation.personaId);
      if (!conversationPersona) {
        return reply.status(404).send({ error: 'Persona not found' });
      }
      if (!hasGroupAccess(conversationPersona.groupId, orgId)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
      personaSystemPrompt = conversationPersona.systemPrompt || undefined;
    }

    const lastUser = [...newMessages].reverse().find(m => m.role === 'user');
    if (lastUser) {
      await saveMessage(
        conversationId,
        'user',
        typeof lastUser.content === 'string' ? lastUser.content : JSON.stringify(lastUser.content),
      );
    }

    const messages = [...newMessages];
    if (personaSystemPrompt) {
      const evalStyle = await getReplyStyle('product_eval');
      const stylePrompt = evalStyle?.prompt || '';
      messages.unshift({ role: 'system', content: `${stylePrompt}\n\n${personaSystemPrompt}` });
    }

    const result = await analyzeProduct(messages);

    await writeSSE({
      reply,
      stream: result.stream,
      abort: result.abort,
      meta: { conversationId },
      onDone: async (fullText) => {
        if (fullText) {
          saveMessage(conversationId, 'assistant', fullText).catch((err) => {
            console.warn('Failed to save product assistant message:', err);
          });
        }
      },
    });
  });

  // ─── Project CRUD ───

  app.get('/product/projects', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;
    await ensureOrgSeeded(pool, orgId);
    return reply.send(await listProjects(orgId));
  });

  app.get('/product/projects/:id', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const project = await getProject(id);
    if (!project) return reply.status(404).send({ error: 'Project not found' });
    if (!canReadProject(project, orgId)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }
    return reply.send(project);
  });

  const projectBodySchema = {
    type: 'object',
    required: ['name'],
    properties: {
      name: { type: 'string' },
      description: { type: 'string' },
      ideaDescription: { type: 'string' },
      problemStatement: { type: 'string' },
      valueProposition: { type: 'string' },
      competitiveLandscape: { type: 'string' },
      salesModel: { type: 'string' },
      technicalFactors: { type: 'string' },
      targetAudience: { type: 'string' },
      csvData: {},
      csvFilename: { type: 'string' },
      personaId: { type: 'string' },
    },
  } as const;

  app.post('/product/projects', { preHandler: [logtoMiddleware], schema: { body: projectBodySchema } }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;
    const project = await createProject({ ...(request.body as any), groupId: orgId });
    return reply.status(201).send(project);
  });

  app.put('/product/projects/:id', { preHandler: [logtoMiddleware], schema: { body: projectBodySchema } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const existing = await getProject(id);
    if (!existing) return reply.status(404).send({ error: 'Project not found' });
    if (existing.source === 'seed') {
      return reply.status(403).send({ error: 'Built-in product ideas cannot be updated' });
    }
    if (!canWriteProject(existing, orgId)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }
    const project = await updateProject(id, request.body as any);
    return reply.send(project);
  });

  app.delete('/product/projects/:id', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const existing = await getProject(id);
    if (!existing) return reply.status(404).send({ error: 'Project not found' });
    if (existing.source === 'seed') {
      return reply.status(403).send({ error: 'Built-in product ideas cannot be deleted' });
    }
    if (!canWriteProject(existing, orgId)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }
    const deleted = await deleteProject(id);
    if (!deleted) return reply.status(404).send({ error: 'Project not found' });
    return reply.status(204).send();
  });

  // ─── CSV Upload ───

  app.post('/product/csv/upload', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const data = await request.file();
    if (!data) return reply.status(400).send({ error: 'No file uploaded' });
    if (!data.filename.endsWith('.csv')) return reply.status(400).send({ error: 'Only .csv files allowed' });
    const buf = await data.toBuffer();
    const text = buf.toString('utf-8');
    try {
      const rows = parse(text, { columns: true, skip_empty_lines: true, trim: true });
      return reply.send({ filename: data.filename, rows, count: rows.length });
    } catch {
      return reply.status(400).send({ error: 'Failed to parse CSV' });
    }
  });

  // ─── Test (Evaluation) ───

  app.post('/product/projects/:id/test', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const { id } = request.params as { id: string };
    const project = await getProject(id);
    if (!project) return reply.status(404).send({ error: 'Project not found' });
    if (!canReadProject(project, orgId)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    const body = (request.body ?? {}) as { personaId?: string };
    const personaId = body.personaId?.trim() || project.personaId?.trim() || '';
    let personaPrompt = '';
    let personaRecord: Awaited<ReturnType<typeof getPersona>> | null = null;
    if (personaId) {
      personaRecord = await getPersona(personaId);
      if (!personaRecord) {
        return reply.status(404).send({ error: 'Persona not found' });
      }
      if (!hasGroupAccess(personaRecord.groupId, orgId)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
      if (personaRecord.systemPrompt) personaPrompt = personaRecord.systemPrompt;
    }

    const evalStyle = await getReplyStyle('product_eval');
    const evalPrompt = evalStyle?.prompt || '';

    const productText = [
      project.name ? `Product Name: ${project.name}` : '',
      project.ideaDescription ? `Idea Description: ${project.ideaDescription}` : '',
      project.problemStatement ? `Problem Statement: ${project.problemStatement}` : '',
      project.valueProposition ? `Value Proposition: ${project.valueProposition}` : '',
      project.competitiveLandscape ? `Competitive Landscape: ${project.competitiveLandscape}` : '',
      project.salesModel ? `Sales Model: ${project.salesModel}` : '',
      project.technicalFactors ? `Technical Factors: ${project.technicalFactors}` : '',
      project.targetAudience ? `Target Audience: ${project.targetAudience}` : '',
    ].filter(Boolean).join('\n');

    const systemContent = personaPrompt
      ? `${evalPrompt}\n\nPersona: ${personaPrompt}\n\nProduct Concept:\n${productText}`
      : `${evalPrompt}\n\nProduct Concept:\n${productText}`;

    const response = await fetch(env.LLM_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${env.LLM_API_KEY}` },
      body: JSON.stringify({
        model: env.LLM_MODEL,
        messages: [
          { role: 'system', content: systemContent },
          { role: 'user', content: PRODUCT_EVAL_JSON_INSTRUCTION },
        ],
        temperature: 0.3,
        max_tokens: 3000,
        stream: false,
      }),
      signal: AbortSignal.timeout(60_000),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      return reply.status(502).send({ error: `LLM error: ${response.status} ${text}` });
    }

    const data = await response.json() as any;
    const fullText = data?.choices?.[0]?.message?.content?.trim();
    if (!fullText) return reply.status(502).send({ error: 'No content in LLM response' });

    const { outputText, evaluation: parsedEvaluation } = parseEvaluationFromLlm(fullText);
    const evaluation = 'raw' in parsedEvaluation
      ? parsedEvaluation
      : finalizeEvaluation(
          parsedEvaluation,
          personaRecord
            ? { id: personaRecord.id, name: personaRecord.name, context: personaRecord.context }
            : undefined,
        );

    await updateProject(id, {
      status: 'tested',
      evaluation,
    });

    return reply.send({ text: outputText, evaluation });
  });
}
