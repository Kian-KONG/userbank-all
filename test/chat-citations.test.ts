import assert from 'node:assert/strict';
import test from 'node:test';
import {
  chatReducer,
  chatStreamAppend,
  chatStreamResetContent,
  chatStreamStarted,
  chatStreamSucceeded,
  chatStreamTool,
  initialChatState,
  mergeCitations,
} from '../src/features/chat/model/chat-slice.ts';
import type { Citation, Usage } from '../src/types/chat.ts';

function citation(id: string, url?: string): Citation {
  return { id, title: `Title ${id}`, snippet: '', url };
}

const zeroUsage: Usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };

function streamingState() {
  return chatReducer(initialChatState, chatStreamStarted({
    userMsg: { id: 'u1', role: 'user', content: 'hi', timestamp: 1 },
    assistantMsgs: [{ id: 'a1', role: 'assistant', content: '', personaId: 'p1', timestamp: 2 }],
    streamingPersonaId: 'p1',
  }));
}

function succeed(
  state: ReturnType<typeof streamingState>,
  overrides: Partial<Parameters<typeof chatStreamSucceeded>[0]> = {},
) {
  return chatReducer(state, chatStreamSucceeded({
    conversationId: 'conv-1',
    title: 'T',
    selectedPersonaIds: ['p1'],
    results: {},
    fallbackCitations: [],
    fallbackUsage: zeroUsage,
    ...overrides,
  }));
}

test('mergeCitations dedupes by url and keeps existing order', () => {
  const existing = [citation('a', 'https://x/1')];
  const merged = mergeCitations(existing, [
    citation('dup', 'https://x/1'),
    citation('b', 'https://x/2'),
  ]);
  assert.deepEqual(merged.map((c) => c.id), ['a', 'b']);
});

test('mergeCitations dedupes url-less citations by id', () => {
  const merged = mergeCitations([citation('a')], [citation('a'), citation('b')]);
  assert.deepEqual(merged.map((c) => c.id), ['a', 'b']);
});

test('chatStreamSucceeded keeps web citations merged during streaming', () => {
  let state = streamingState();
  state = chatReducer(state, chatStreamTool({
    targetId: 'a1',
    trace: { name: 'web_search', status: 'done', citations: [citation('web', 'https://web/1')] },
  }));
  state = succeed(state, {
    results: { p1: { citations: [citation('rag', 'https://rag/1')], usage: zeroUsage } },
  });
  const message = state.messages.find((m) => m.id === 'a1')!;
  assert.deepEqual(message.citations?.map((c) => c.id), ['web', 'rag']);
});

test('chatStreamSucceeded does not duplicate citations already streamed', () => {
  let state = streamingState();
  state = chatReducer(state, chatStreamTool({
    targetId: 'a1',
    trace: { name: 'web_search', status: 'done', citations: [citation('web', 'https://web/1')] },
  }));
  state = succeed(state, {
    results: { p1: { citations: [citation('web-copy', 'https://web/1')], usage: zeroUsage } },
  });
  const message = state.messages.find((m) => m.id === 'a1')!;
  assert.deepEqual(message.citations?.map((c) => c.id), ['web']);
});

test('chatStreamSucceeded keeps current citations when result and fallback are empty', () => {
  let state = streamingState();
  state = chatReducer(state, chatStreamTool({
    targetId: 'a1',
    trace: { name: 'web_search', status: 'done', citations: [citation('web', 'https://web/1')] },
  }));
  state = succeed(state);
  const message = state.messages.find((m) => m.id === 'a1')!;
  assert.deepEqual(message.citations?.map((c) => c.id), ['web']);
});

test('chatStreamSucceeded applies fallback citations when the message has none', () => {
  const state = succeed(streamingState(), { fallbackCitations: [citation('fb', 'https://fb/1')] });
  const message = state.messages.find((m) => m.id === 'a1')!;
  assert.deepEqual(message.citations?.map((c) => c.id), ['fb']);
});

test('chatStreamResetContent clears partial content before a retry', () => {
  let state = streamingState();
  state = chatReducer(state, chatStreamAppend({ targetId: 'a1', chunk: 'partial' }));
  state = chatReducer(state, chatStreamResetContent('a1'));
  assert.equal(state.messages.find((m) => m.id === 'a1')!.content, '');
});