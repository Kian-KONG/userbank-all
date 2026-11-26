import test from 'node:test';
import assert from 'node:assert/strict';
import type { MessageRow } from '../../src/modules/chat/context.js';

const { buildStructuredContext } = await import('../../src/modules/chat/context-builder.js');

function row(id: string, role: string, content: string): MessageRow {
  return {
    id,
    conversationId: 'conv-1',
    role,
    content,
    personaId: null,
    citations: null,
    evidence: null,
    createdAt: new Date().toISOString(),
  };
}

const history = [
  row('m1', 'user', 'earlier question'),
  row('m2', 'assistant', 'earlier answer'),
  row('m3', 'user', 'current question'),
];

test('buildStructuredContext excludes the already-persisted current user message', async () => {
  const ctx = await buildStructuredContext({
    conversationId: 'conv-1',
    incomingMessages: [{ role: 'user', content: 'current question' }],
    currentUserMessageId: 'm3',
    historyMessages: history,
    memories: [],
  });

  assert.ok(ctx.formatted.includes('earlier question'));
  assert.ok(ctx.formatted.includes('earlier answer'));
  assert.ok(!ctx.formatted.includes('current question'));
});

test('buildStructuredContext keeps full history when no current message id is given', async () => {
  const ctx = await buildStructuredContext({
    conversationId: 'conv-1',
    incomingMessages: [{ role: 'user', content: 'current question' }],
    historyMessages: history,
    memories: [],
  });

  assert.ok(ctx.formatted.includes('current question'));
});

test('buildStructuredContext exclusion also applies on the truncated-history path', async () => {
  // Force truncation with a tiny remaining budget by filling the context with
  // a large persona prompt, then verify the current question is still absent.
  const bigHistory = [
    ...history,
    row('m4', 'assistant', 'x'.repeat(200_000)),
  ];
  const ctx = await buildStructuredContext({
    conversationId: 'conv-1',
    incomingMessages: [{ role: 'user', content: 'current question' }],
    currentUserMessageId: 'm3',
    historyMessages: bigHistory,
    memories: [],
    personaPrompt: 'p'.repeat(200_000),
  });

  assert.ok(!ctx.formatted.includes('current question'));
});