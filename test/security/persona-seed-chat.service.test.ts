import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSeedChatForPersona } from '../../src/modules/persona/persona-seed-chat.service.js';
import type { Persona } from '../../src/modules/persona/persona.service.js';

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
});

test('buildSeedChatForPersona generates similar interview chat for other seed personas', () => {
  const persona = buildPersona({
    id: 'org-a::seed-b2c-felix-weber',
    source: 'seed',
    traits: {
      category: 'Smart Planner',
      usageBehavior: 'I actively optimize schedules from my phone.',
      needs: 'I need integrated visibility and low-friction automation.',
      problems: 'I am frustrated by fragmented apps and weak interoperability.',
      personality: 'I am structured and long-term oriented.',
      location: 'Dusseldorf',
    },
    context: {
      locale: 'en',
    },
  });

  const seedChat = buildSeedChatForPersona(persona);

  assert.ok(seedChat);
  assert.equal(seedChat?.source, 'generated');
  assert.equal(seedChat?.messages.length, 8);
  assert.match(seedChat?.messages[3].content ?? '', /fragmented/i);
});

test('buildSeedChatForPersona returns null for non-seed personas', () => {
  const persona = buildPersona({ source: 'user' });
  const seedChat = buildSeedChatForPersona(persona);
  assert.equal(seedChat, null);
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