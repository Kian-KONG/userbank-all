import { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';
import { listPersonas, createPersona, getPersona, updatePersona, deletePersona } from './persona.service.js';
import { uploadPersonaDocument, listPersonaDocuments, getPersonaDocument, deletePersonaDocument } from './persona-document.service.js';
import { runSkill, listSkills } from '../skills/registry.js';
import type { DistillInput, DistillOutput } from '../skills/persona-distiller.js';
import { env } from '../../config/env.js';
import { loadSeedPersonaChats } from '../../plugins/db/org-seeding.js';
import { buildSeedChatForPersona } from './persona-seed-chat.service.js';
import { getGenerator, listGenerators } from './persona-generator.service.js';
import { generatePersonaAvatar } from './persona-avatar-gen.js';
import { GENERATE_PROMPT_SYSTEM } from './persona-prompt.js';
import { pool } from '../../plugins/db.js';
import { ensureOrgSeeded } from '../../plugins/db/org-seeding.js';
import { logtoMiddleware } from '../auth/logto.js';
import type { LogtoUser } from '../auth/logto.js';
import { getConversation } from '../chat/context.js';
import { requireOrgId, canReadPersonaResource, canWritePersonaResource, canAccessConversation } from '../auth/guards.js';
import { PERSONA_AVATAR_EXTENSIONS, PERSONA_DOCUMENT_EXTENSIONS, resolveUploadExtension, UploadExtensionError } from '../../utils/upload-extension.js';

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
    newsEnabled: { type: 'boolean' },
    traits: {
      type: 'object',
      additionalProperties: true,
      properties: {
        // Classification
        segment: { type: 'string', enum: ['B2C', 'B2B'] },
        category: { type: 'string' },
        lastConversationTime: { type: 'string' },
        conversationCount: { type: 'number' },
        detailProfile: { type: 'string' },
        // Common (B2C + B2B)
        gender: { type: 'string', enum: ['male', 'female', 'unisex'] },
        age: { type: 'number' },
        location: { type: 'string' },
        familyInfo: { type: 'string' },
        personality: { type: 'string' },
        mbti: { type: 'string' },
        // B2C-specific
        hobby: { type: 'string' },
        profession: { type: 'string' },
        consumptionBehavior: { type: 'string' },
        usageBehavior: { type: 'string' },
        needs: { type: 'string' },
        problems: { type: 'string' },
        // B2B-specific
        companyName: { type: 'string' },
        industrySector: { type: 'string' },
        businessUnit: { type: 'string' },
        department: { type: 'string' },
        jobTitle: { type: 'string' },
        leadershipStyle: { type: 'string' },
        strategicPartnerships: { type: 'string' },
        strategicPriorities: { type: 'string' },
        painPoints: { type: 'string' },
        // Legacy/general
        identity: { type: 'string' },
        expertise: { type: 'array', items: { type: 'string' } },
        preferences: { type: 'array', items: { type: 'string' } },
        goals: { type: 'array', items: { type: 'string' } },
        style: { type: 'string' },
      },
    },
    context: {
      type: 'object',
      additionalProperties: true,
      properties: {
        newsQuery: { type: 'string' },
        aliases: { type: 'array', items: { type: 'string' } },
        topics: { type: 'array', items: { type: 'string' } },
        locale: { type: 'string' },
      },
    },
  },
} as const;

const generateBodySchema = {
  type: 'object',
  required: ['description'],
  properties: {
    description: { type: 'string' },
    existingPrompt: { type: 'string' },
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

function canReadPersona(
  persona: Awaited<ReturnType<typeof getPersona>>,
  orgId: string,
  userSub: string,
): boolean {
  if (!persona) return false;
  return canReadPersonaResource(persona, orgId, userSub);
}

function canWritePersona(
  persona: Awaited<ReturnType<typeof getPersona>>,
  orgId: string,
  userSub: string,
): boolean {
  if (!persona) return false;
  return canWritePersonaResource(persona, orgId, userSub);
}

async function withGeneratedAvatar(
  request: { log: { warn: (obj: unknown, msg?: string) => void } },
  profile: Record<string, unknown>,
  audienceHint: string,
): Promise<{ profile: Record<string, unknown>; avatar?: string }> {
  try {
    const avatar = await generatePersonaAvatar(
      profile && typeof profile === 'object' ? profile : {},
      audienceHint,
    );
    return avatar ? { profile, avatar } : { profile };
  } catch (err) {
    request.log.warn({ err }, 'auto-generated persona avatar failed');
    return { profile };
  }
}

export async function personaRoutes(app: FastifyInstance) {
  app.get('/personas', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;
    await ensureOrgSeeded(pool, orgId);
    const list = await listPersonas(orgId, user.sub);
    return reply.send(list);
  });

  app.get('/personas/:id/seed-chat', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const persona = await getPersona(id);
    if (!persona) return reply.status(404).send({ error: 'Persona not found' });
    if (!canReadPersona(persona, orgId, user.sub)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    const seedChats = await loadSeedPersonaChats(orgId);
    const seedChat = buildSeedChatForPersona(persona, seedChats);
    if (!seedChat) {
      return reply.status(400).send({ error: 'Seed chat is only available for seed personas' });
    }

    return reply.send({
      personaId: persona.id,
      source: seedChat.source,
      messages: seedChat.messages,
    });
  });

  app.post('/personas', { preHandler: [logtoMiddleware], schema: { body: personaBodySchema } }, async (request, reply) => {
    const body = request.body as { name: string; systemPrompt?: string; description?: string; model?: string; temperature?: number; avatar?: string; newsEnabled?: boolean; traits?: Record<string, unknown>; context?: Record<string, unknown> };
    const name = body.name.trim();
    if (!name) return reply.status(400).send({ error: 'name is required' });

    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;
    const persona = await createPersona({ ...body, groupId: orgId, userId: user.sub });
    return reply.status(201).send(persona);
  });

  app.put('/personas/:id', { preHandler: [logtoMiddleware], schema: { body: personaBodySchema } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const body = request.body as { name?: string; systemPrompt?: string; description?: string; model?: string; temperature?: number; avatar?: string; newsEnabled?: boolean; traits?: Record<string, unknown>; context?: Record<string, unknown> };

    const existing = await getPersona(id);
    if (!existing) return reply.status(404).send({ error: 'Persona not found' });
    if (!canWritePersona(existing, orgId, user.sub)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    const persona = await updatePersona(id, body);
    return reply.send(persona);
  });

  app.delete('/personas/:id', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const persona = await getPersona(id);
    if (!persona) return reply.status(404).send({ error: 'Persona not found' });
    if (persona.source === 'seed') return reply.status(403).send({ error: 'Built-in personas cannot be deleted' });
    if (!canWritePersona(persona, orgId, user.sub)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }
    const deleted = await deletePersona(id);
    if (!deleted) return reply.status(404).send({ error: 'Persona not found' });
    return reply.status(204).send();
  });

  // ─── Persona Documents ───

  app.get('/personas/:id/documents', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const persona = await getPersona(id);
    if (!persona) return reply.status(404).send({ error: 'Persona not found' });
    if (!canReadPersona(persona, orgId, user.sub)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    const docs = await listPersonaDocuments(id);
    return reply.send(docs);
  });

  app.post('/personas/:id/documents/upload', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const persona = await getPersona(id);
    if (!persona) return reply.status(404).send({ error: 'Persona not found' });
    if (!canWritePersona(persona, orgId, user.sub)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    const data = await request.file();
    if (!data) return reply.status(400).send({ error: 'No file uploaded' });

    let ext: string;
    try {
      ext = resolveUploadExtension(data.filename, PERSONA_DOCUMENT_EXTENSIONS);
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : 'Invalid file type' });
    }
    const tmpFile = join(os.tmpdir(), `persona-${randomUUID()}.${ext}`);
    const buffer = await data.toBuffer();
    await writeFile(tmpFile, buffer);

    try {
      const doc = await uploadPersonaDocument(id, data.filename, tmpFile);
      return reply.status(201).send(doc);
    } catch (err) {
      const status = typeof err === 'object' && err && 'statusCode' in err
        ? Number((err as { statusCode?: number }).statusCode)
        : 0;
      if (status >= 400 && status < 500) {
        return reply.status(status).send({ error: err instanceof Error ? err.message : 'Upload failed' });
      }
      throw err;
    } finally {
      await unlink(tmpFile).catch(() => {});
    }
  });

  app.get('/personas/:id/documents/:docId', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id, docId } = request.params as { id: string; docId: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const persona = await getPersona(id);
    if (!persona) return reply.status(404).send({ error: 'Persona not found' });
    if (!canReadPersona(persona, orgId, user.sub)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    const doc = await getPersonaDocument(docId);
    if (doc && doc.personaId !== id) {
      return reply.status(404).send({ error: 'Document not found' });
    }
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    return reply.send(doc);
  });

  app.delete('/personas/:id/documents/:docId', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id, docId } = request.params as { id: string; docId: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const persona = await getPersona(id);
    if (!persona) return reply.status(404).send({ error: 'Persona not found' });
    if (!canWritePersona(persona, orgId, user.sub)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    const doc = await getPersonaDocument(docId);
    if (doc && doc.personaId !== id) {
      return reply.status(404).send({ error: 'Document not found' });
    }

    if (doc?.source === 'seed') {
      return reply.status(403).send({ error: 'Seed documents cannot be deleted' });
    }

    const deleted = await deletePersonaDocument(docId);
    if (!deleted) return reply.status(404).send({ error: 'Document not found' });
    return reply.status(204).send();
  });

  // ─── Avatar upload ───

  app.post('/personas/:id/avatar', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const persona = await getPersona(id);
    if (!persona) return reply.status(404).send({ error: 'Persona not found' });
    if (!canWritePersona(persona, orgId, user.sub)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    const data = await request.file();
    if (!data) return reply.status(400).send({ error: 'No file uploaded' });

    // SVG is rejected: it can embed scripts and would execute when served
    // from the API origin. Seed avatars may still be SVG (trusted assets).
    let ext: string;
    try {
      ext = resolveUploadExtension(data.filename, PERSONA_AVATAR_EXTENSIONS);
    } catch (error) {
      if (error instanceof UploadExtensionError) {
        return reply.status(400).send({ error: `Invalid image type. Allowed: ${PERSONA_AVATAR_EXTENSIONS.join(', ')}` });
      }
      throw error;
    }

    const buffer = await data.toBuffer();
    if (buffer.length > 5 * 1024 * 1024) {
      return reply.status(400).send({ error: 'File too large (max 5MB)' });
    }

    const localDir = join(process.cwd(), 'data', 'avatars');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(localDir, { recursive: true });
    const localFile = join(localDir, `${id}.${ext}`);
    await writeFile(localFile, buffer);
    const avatarUrl = `/data/avatars/${id}.${ext}`;
    await updatePersona(id, { avatar: avatarUrl });
    return reply.send({ avatar: avatarUrl });
  });

  // ─── Skill: distill persona from conversation ───

  app.post('/personas/distill', { preHandler: [logtoMiddleware], schema: { body: distillBodySchema } }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const body = request.body as { conversationId: string; personaId?: string; personaName?: string };
    const conversationId = body.conversationId;
    if (!conversationId) {
      return reply.status(400).send({ error: 'conversationId is required' });
    }

    const conversation = await getConversation(conversationId);
    if (!conversation) {
      return reply.status(404).send({ error: 'Conversation not found' });
    }
    if (!canAccessConversation(conversation, orgId, user.sub)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    if (body.personaId) {
      const targetPersona = await getPersona(body.personaId);
      if (!targetPersona) {
        return reply.status(404).send({ error: 'Persona not found' });
      }
      if (!canWritePersona(targetPersona, orgId, user.sub)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
    }

    try {
      const result = await runSkill<DistillInput, DistillOutput>('persona-distiller', {
        conversationId,
        personaId: body.personaId,
        personaName: body.personaName,
        groupId: orgId,
      });
      return reply.send(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return reply.status(400).send({ error: message });
    }
  });

  // ─── Prompt generation ───

  app.post('/personas/generate-prompt', { preHandler: [logtoMiddleware], schema: { body: generateBodySchema } }, async (request, reply) => {
    const body = request.body as { description: string; existingPrompt?: string };
    const description = body.description?.trim();
    if (!description) return reply.status(400).send({ error: 'description is required' });

    const existing = body.existingPrompt?.trim();
    const existingContext = existing
      ? `\n\nExisting prompt (improve this, keeping its strengths):\n${existing}`
      : '';

    try {
      const response = await fetch(env.LLM_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${env.LLM_API_KEY}`,
        },
        body: JSON.stringify({
          model: env.LLM_MODEL,
          messages: [
            {
              role: 'system',
              content: `${GENERATE_PROMPT_SYSTEM}${existingContext}`,
            },
            { role: 'user', content: `Create a persona for: ${description}` },
          ],
          temperature: 0.7,
          max_tokens: 2000,
          stream: false,
        }),
        signal: AbortSignal.timeout(30_000),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        return reply.status(502).send({ error: `LLM error: ${response.status} ${text}` });
      }

      const data = await response.json() as any;
      const content = data?.choices?.[0]?.message?.content?.trim();
      if (!content) return reply.status(502).send({ error: 'No content in LLM response' });

      try {
        const profile = JSON.parse(content);
        return reply.send({
          name: profile.name ?? '',
          description: profile.description ?? '',
          systemPrompt: profile.systemPrompt ?? content,
          latentAxes: profile.latentAxes ?? undefined,
        });
      } catch {
        return reply.send({ name: '', description: '', systemPrompt: content });
      }
    } catch (err) {
      return reply.status(502).send({ error: `LLM request failed: ${(err as Error).message || 'Unknown'}` });
    }
  });

  // ─── Persona generation ───

  app.get('/personas/generators', async (_request, reply) => {
    return reply.send(await listGenerators());
  });

  const generateProfileBodySchema = {
    type: 'object',
    required: ['generatorId', 'input'],
    properties: {
      generatorId: { type: 'string' },
      input: { type: 'string' },
    },
  } as const;

  app.post('/personas/generate-profile', { preHandler: [logtoMiddleware], schema: { body: generateProfileBodySchema } }, async (request, reply) => {
    const body = request.body as { generatorId: string; input: string };
    const input = body.input?.trim();
    if (!input) return reply.status(400).send({ error: 'input is required' });

    const generator = await getGenerator(body.generatorId);
    if (!generator) return reply.status(404).send({ error: 'Generator not found' });

    const response = await fetch(env.LLM_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${env.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.LLM_MODEL,
        messages: [
          { role: 'system', content: generator.prompt },
          { role: 'user', content: `Target Audience: ${input}` },
        ],
        temperature: 0.7,
        max_tokens: 2000,
        stream: false,
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      return reply.status(502).send({ error: `LLM error: ${response.status} ${text}` });
    }

    const data = await response.json() as any;
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) return reply.status(502).send({ error: 'No content in LLM response' });

    try {
      const profile = JSON.parse(content);
      return reply.send(await withGeneratedAvatar(request, profile, input));
    } catch {
      return reply.send(await withGeneratedAvatar(request, { raw: content }, input));
    }
  });

  // ─── Skills list ───

  app.get('/skills', async (_request, reply) => {
    return reply.send(listSkills());
  });
}
