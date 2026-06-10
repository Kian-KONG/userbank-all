import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSeedChatForPersona,
  buildSeedConversationId,
  buildSeedGroupConversationId,
  deriveSeedConversationTitle,
  resolveSeedConversationTime,
  resolveSeedConversationsForPersona,
  resolveSeedPersonaConversationBaseTime,
  SEED_CHAT_ANCHOR_DATE,
} from '../../src/modules/persona/persona-seed-chat.service.js';
import type { Persona } from '../../src/modules/persona/persona.service.js';

const SAMPLE_SEED_CHATS = {
  personas: {
    'seed-b2c-felix-weber': {
      conversations: [
        {
          id: 'five-year-roadmap',
          messages: [
            { role: 'user' as const, content: 'How do you plan upgrades over five years?' },
            { role: 'assistant' as const, content: 'I phase investments with clear milestones.' },
            { role: 'user' as const, content: 'What compatibility proof do you require?' },
            { role: 'assistant' as const, content: 'Published upgrade paths and module specs.' },
          ],
        },
        {
          id: 'lifecycle-tco',
          messages: [
            { role: 'user' as const, content: 'How do you model lifecycle TCO?' },
            { role: 'assistant' as const, content: 'I track capex, opex, and residual value annually.' },
          ],
        },
      ],
    },
  },
};

test('buildSeedChatForPersona returns canonical real chat for Alexander seed persona', () => {
  const persona = buildPersona({
    id: 'org-a::seed-b2c-alexander-schmidt',
    source: 'seed',
  });

  const seedChat = buildSeedChatForPersona(persona);

  assert.ok(seedChat);
  assert.equal(seedChat?.source, 'real');
  assert.equal(seedChat?.messages.length, 8);
  assert.match(seedChat?.messages[1].content ?? '', /Um… theft protection\?/);
  assert.match(
    deriveSeedConversationTitle(seedChat?.messages ?? []),
    /lifestyle factors/i,
  );
});

test('resolveSeedConversationsForPersona loads multiple seed-file conversations', () => {
  const persona = buildPersona({
    id: 'org-a::seed-b2c-felix-weber',
    source: 'seed',
  });

  const conversations = resolveSeedConversationsForPersona(persona, SAMPLE_SEED_CHATS);

  assert.ok(conversations);
  assert.equal(conversations?.length, 2);
  assert.equal(conversations?.[0].id, 'five-year-roadmap');
  assert.equal(conversations?.[1].id, 'lifecycle-tco');
  assert.match(conversations?.[0].messages[1].content ?? '', /milestones/i);
});

test('buildSeedGroupConversationId namespaces org and group', () => {
  assert.equal(
    buildSeedGroupConversationId('local-dev', 'b2b-hvac-delivery-panel', 'installer-training-rollout'),
    'local-dev::seed-group-chat::b2b-hvac-delivery-panel::installer-training-rollout',
  );
});

test('buildSeedConversationId keeps Alexander on legacy default id', () => {
  assert.equal(
    buildSeedConversationId('org-a::seed-b2c-alexander-schmidt', 'default'),
    'org-a::seed-b2c-alexander-schmidt::seed-chat',
  );
  assert.equal(
    buildSeedConversationId('org-a::seed-b2c-felix-weber', 'five-year-roadmap'),
    'org-a::seed-b2c-felix-weber::seed-chat::five-year-roadmap',
  );
});

test('deriveSeedConversationTitle uses the latest user question', () => {
  const title = deriveSeedConversationTitle([
    { role: 'user', content: 'First question?' },
    { role: 'assistant', content: 'First answer.' },
    { role: 'user', content: 'Latest question about quiet operation?' },
    { role: 'assistant', content: 'Latest answer.' },
  ]);

  assert.equal(title, 'Latest question about quiet operation?');
});

test('buildSeedChatForPersona returns null for non-seed personas', () => {
  const persona = buildPersona({ source: 'user' });
  const seedChat = buildSeedChatForPersona(persona);
  assert.equal(seedChat, null);
});

test('resolveSeedPersonaConversationBaseTime anchors Alexander on Jun 10 and spreads others earlier', () => {
  const alexander = resolveSeedPersonaConversationBaseTime('org-a::seed-b2c-alexander-schmidt');
  const thomas = resolveSeedPersonaConversationBaseTime('org-a::seed-b2c-thomas-wagner');
  const felix = resolveSeedPersonaConversationBaseTime('org-a::seed-b2c-felix-weber');

  assert.equal(alexander.getUTCMonth(), 5);
  assert.equal(alexander.getUTCDate(), 10);
  assert.equal(alexander.getUTCFullYear(), SEED_CHAT_ANCHOR_DATE.getUTCFullYear());

  assert.ok(thomas.getTime() < alexander.getTime());
  assert.ok(felix.getTime() < alexander.getTime());
  assert.notEqual(thomas.toISOString(), felix.toISOString());
});

test('resolveSeedConversationTime spaces older conversations days apart', () => {
  const base = resolveSeedPersonaConversationBaseTime('org-a::seed-b2c-julia-fischer');
  const newest = resolveSeedConversationTime(base, 0);
  const older = resolveSeedConversationTime(base, 1);

  assert.equal(newest.toISOString(), base.toISOString());
  assert.ok(older.getTime() < newest.getTime());
  assert.ok(newest.getTime() - older.getTime() >= 2 * 24 * 60 * 60 * 1000);
});

function buildPersona(overrides: Partial<Persona>): Persona {
  return {
    id: 'persona-1',
    name: 'Persona',
    systemPrompt: '',
    description: '',
    model: 'deepseek-v4-pro',
    temperature: 0.7,
    avatar: null,
    traits: {},
    context: {},
    newsEnabled: false,
    source: 'seed',
    groupId: 'org-a',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}
