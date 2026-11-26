import { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';
import { uploadMedia, analyzeProduct } from './product.service.js';
import { PRODUCT_MEDIA_EXTENSIONS, resolveUploadExtension } from '../../utils/upload-extension.js';
import { resolvePersonaRuntime, type PersonaRuntime } from '../persona/persona-runtime.js';
import { createConversation, getConversation, saveMessage, updateConversationPersona } from '../chat/context.js';
import { normalizeMessages, writeSSE } from '../chat/helpers.js';
import { getReplyStyle } from '../chat/reply-styles.service.js';
import { listProjects, getProject, createProject, updateProject, deleteProject } from './product-project.service.js';
import { parse } from 'csv-parse/sync';
import { env } from '../../config/env.js';
import { logtoMiddleware } from '../auth/logto.js';
import type { LogtoUser } from '../auth/logto.js';
import { pool } from '../../plugins/db.js';
import { ensureOrgSeeded } from '../../plugins/db/org-seeding.js';
import { requireOrgId, hasGroupAccess, canAccessConversation, canReadPersonaResource } from '../auth/guards.js';
import {
  aggregateEvaluations,
  finalizeEvaluation,
  parseEvaluationFromLlm,
  PRODUCT_EVAL_JSON_INSTRUCTION,
  type ProductEvaluation,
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

    let ext: string;
    try {
      ext = resolveUploadExtension(data.filename, PRODUCT_MEDIA_EXTENSIONS);
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : 'Invalid file type' });
    }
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
      if (!canAccessConversation(conversation, orgId, user.sub)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
    }

    let personaRuntime: PersonaRuntime | null = null;
    const requestedPersonaId = body.personaId || null;
    if (requestedPersonaId) {
      const persona = await resolvePersonaRuntime(requestedPersonaId);
      if (!persona) {
        return reply.status(404).send({ error: 'Persona not found' });
      }
      if (!canReadPersonaResource(persona, orgId, user.sub)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
      personaRuntime = persona;
    }

    if (!conversationId) {
      const firstMsg = newMessages.find(m => m.role === 'user');
      const title = typeof firstMsg?.content === 'string' ? firstMsg.content.slice(0, 80) : 'Product chat';
      const conv = await createConversation(title, requestedPersonaId ?? undefined, orgId, 'single', user.sub);
      conversationId = conv.id;
      conversation = conv;
    }

    if (requestedPersonaId && conversation && requestedPersonaId !== conversation.personaId) {
      await updateConversationPersona(conversationId, requestedPersonaId);
    }

    if (!personaRuntime && conversation?.personaId) {
      const conversationPersona = await resolvePersonaRuntime(conversation.personaId);
      if (!conversationPersona) {
        return reply.status(404).send({ error: 'Persona not found' });
      }
      if (!canReadPersonaResource(conversationPersona, orgId, user.sub)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
      personaRuntime = conversationPersona;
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
    if (personaRuntime?.systemPrompt) {
      const evalStyle = await getReplyStyle('product_eval');
      const stylePrompt = evalStyle?.prompt || '';
      messages.unshift({ role: 'system', content: `${stylePrompt}\n\n${personaRuntime.systemPrompt}` });
    }

    const result = await analyzeProduct(messages, { temperature: personaRuntime?.temperature });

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
      problemStatement: { type: 'string' },
      valueProposition: { type: 'string' },
      competitiveLandscape: { type: 'string' },
      salesModel: { type: 'string' },
      technicalFactors: { type: 'string' },
      csvData: {},
      csvFilename: { type: 'string' },
      personaId: { type: 'string' },
      personaIds: { type: 'array', items: { type: 'string' } },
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

  // ─── Batch Delete ───

  app.post('/product/projects/batch-delete', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const body = request.body as { ids?: string[] };
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((id): id is string => Boolean(id)))] : [];
    if (ids.length === 0) return reply.status(400).send({ error: 'ids array is required' });
    if (ids.length > 50) return reply.status(400).send({ error: 'At most 50 projects can be deleted at once' });

    let deleted = 0;
    const errors: { id: string; error: string }[] = [];
    for (const id of ids) {
      const existing = await getProject(id);
      if (!existing) { errors.push({ id, error: 'not found' }); continue; }
      if (existing.source === 'seed') { errors.push({ id, error: 'built-in projects cannot be deleted' }); continue; }
      if (!canWriteProject(existing, orgId)) { errors.push({ id, error: 'not authorized' }); continue; }
      await deleteProject(id);
      deleted++;
    }
    return reply.send({ deleted, total: ids.length, errors: errors.length > 0 ? errors : undefined });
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

  const MAX_TEST_PERSONAS = 5;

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

    const body = (request.body ?? {}) as { personaId?: string; personaIds?: string[] };
    const personaIds = resolveTestPersonaIds(body, project);
    if (personaIds.length > MAX_TEST_PERSONAS) {
      return reply.status(400).send({ error: `At most ${MAX_TEST_PERSONAS} personas can be evaluated at once` });
    }

    const personaRecords: PersonaRuntime[] = [];
    for (const personaId of personaIds) {
      const record = await resolvePersonaRuntime(personaId);
      if (!record) {
        return reply.status(404).send({ error: 'Persona not found' });
      }
      if (!hasGroupAccess(record.groupId, orgId)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
      personaRecords.push(record);
    }

    const evalStyle = await getReplyStyle('product_eval');
    const evalPrompt = evalStyle?.prompt || '';

    const productText = [
      project.name ? `Product Name: ${project.name}` : '',
      project.description ? `Description: ${project.description}` : '',
      project.problemStatement ? `Problem Statement: ${project.problemStatement}` : '',
      project.valueProposition ? `Value Proposition: ${project.valueProposition}` : '',
      project.competitiveLandscape ? `Competitive Landscape: ${project.competitiveLandscape}` : '',
      project.salesModel ? `Sales Model: ${project.salesModel}` : '',
      project.technicalFactors ? `Technical Factors: ${project.technicalFactors}` : '',
    ].filter(Boolean).join('\n');

    const runEvaluation = async (
      personaRecord: PersonaRuntime | null,
    ): Promise<{ outputText: string; evaluation: ProductEvaluation | { raw: string } }> => {
      const personaPrompt = personaRecord?.systemPrompt ?? '';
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
          temperature: personaRecord?.temperature ?? 0.7,
          max_tokens: 3000,
          stream: false,
        }),
        signal: AbortSignal.timeout(60_000),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new Error(`LLM error: ${response.status} ${text}`);
      }

      const data = await response.json() as any;
      const fullText = data?.choices?.[0]?.message?.content?.trim();
      if (!fullText) throw new Error('No content in LLM response');

      const { outputText, evaluation: parsedEvaluation } = parseEvaluationFromLlm(fullText);
      const evaluation = 'raw' in parsedEvaluation
        ? parsedEvaluation
        : finalizeEvaluation(
            parsedEvaluation,
            personaRecord
              ? { id: personaRecord.id, name: personaRecord.name, context: { category: personaRecord.category } }
              : undefined,
          );
      return { outputText, evaluation };
    };

    try {
      // No persona selected: keep legacy single generic evaluation.
      if (personaRecords.length === 0) {
        const { outputText, evaluation } = await runEvaluation(null);
        await updateProject(id, {
          status: 'tested',
          personaIds: [],
          evaluation,
          evaluations: null,
        });
        return reply.send({ text: outputText, evaluation, evaluations: [] });
      }

      const outputs: string[] = [];
      const evaluations: ProductEvaluation[] = [];
      for (const personaRecord of personaRecords) {
        const { outputText, evaluation } = await runEvaluation(personaRecord);
        if (outputText) outputs.push(`${personaRecord!.name}: ${outputText}`);
        if (!('raw' in evaluation)) {
          evaluations.push(evaluation);
        }
      }

      const scored = evaluations.filter((e) => e.firstImpression?.score != null || e.willingnessToPay?.score != null);
      const aggregate = scored.length > 1
        ? aggregateEvaluations(scored)
        : (evaluations[0] ?? { raw: outputs.join('\n\n') });

      await updateProject(id, {
        status: 'tested',
        personaIds,
        evaluation: aggregate,
        evaluations,
      });

      return reply.send({ text: outputs.join('\n\n'), evaluation: aggregate, evaluations });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Evaluation failed';
      return reply.status(502).send({ error: message });
    }
  });
}

/**
 * Resolve the persona ids to evaluate. Prefers the request `personaIds` array,
 * falls back to a single `personaId`, then to whatever is stored on the project.
 */
function resolveTestPersonaIds(
  body: { personaId?: string; personaIds?: string[] },
  project: { personaId?: string | null; personaIds?: unknown },
): string[] {
  const dedupe = (ids: string[]): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of ids) {
      const trimmed = typeof raw === 'string' ? raw.trim() : '';
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        out.push(trimmed);
      }
    }
    return out;
  };

  if (Array.isArray(body.personaIds)) {
    return dedupe(body.personaIds);
  }
  if (typeof body.personaId === 'string' && body.personaId.trim()) {
    return [body.personaId.trim()];
  }
  if (Array.isArray(project.personaIds)) {
    return dedupe(project.personaIds as string[]);
  }
  if (typeof project.personaId === 'string' && project.personaId.trim()) {
    return [project.personaId.trim()];
  }
  return [];
}
