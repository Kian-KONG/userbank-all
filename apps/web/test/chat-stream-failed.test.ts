import assert from 'node:assert/strict';
import test from 'node:test';
import {
  chatReducer,
  chatStreamAppend,
  chatStreamFailed,
  chatStreamStarted,
  initialChatState,
} from '../src/features/chat/model/chat-slice.ts';

function streamingState(personaIds: string[] = ['p1']) {
  return chatReducer(initialChatState, chatStreamStarted({
    userMsg: { id: 'u1', role: 'user', content: 'hi', timestamp: 1 },
    assistantMsgs: personaIds.map((personaId, index) => ({
      id: `a${index + 1}`,
      role: 'assistant' as const,
      content: '',
      personaId,
      timestamp: 2,
    })),
    streamingPersonaId: personaIds[0] ?? null,
  }));
}

test('chatStreamFailed removes empty assistant placeholders and their UI state', () => {
  const failed = chatReducer(streamingState(), chatStreamFailed('boom'));
  assert.equal(failed.status, 'error');
  assert.equal(failed.error, 'boom');
  assert.deepEqual(failed.messages.map((m) => m.id), ['u1']);
  assert.equal(failed.messageUi.a1, undefined);
  assert.deepEqual(failed.streamingMessageIds, []);
  assert.equal(failed.streamingPersonaId, null);
  assert.equal(failed.streamStartedAt, null);
});

test('chatStreamFailed keeps partial answers but finalizes their message UI', () => {
  let state = streamingState();
  state = chatReducer(state, chatStreamAppend({ targetId: 'a1', chunk: 'partial answer' }));
  assert.equal(state.messageUi.a1.phase, 'compressing');
  state = chatReducer(state, chatStreamFailed('boom'));
  const message = state.messages.find((m) => m.id === 'a1')!;
  assert.equal(message.content, 'partial answer');
  assert.deepEqual(state.messageUi.a1, { phase: 'thought', bubblePush: 'done' });
});

test('chatStreamFailed in group mode drops only the personas that never answered', () => {
  let state = streamingState(['p1', 'p2']);
  state = chatReducer(state, chatStreamAppend({ targetId: 'a2', chunk: 'answer from p2' }));
  state = chatReducer(state, chatStreamFailed('boom'));
  assert.deepEqual(state.messages.map((m) => m.id), ['u1', 'a2']);
  assert.equal(state.messageUi.a1, undefined);
  assert.deepEqual(state.messageUi.a2, { phase: 'thought', bubblePush: 'done' });
});

test('chatStreamFailed leaves whitespace-only placeholders out of the thread', () => {
  let state = streamingState();
  state = chatReducer(state, chatStreamAppend({ targetId: 'a1', chunk: '  \n' }));
  state = chatReducer(state, chatStreamFailed('boom'));
  assert.deepEqual(state.messages.map((m) => m.id), ['u1']);
});

test('chatStreamFailed does not touch messages from earlier turns', () => {
  const prior = {
    ...initialChatState,
    messages: [
      { id: 'old-u', role: 'user' as const, content: 'earlier', timestamp: 0 },
      { id: 'old-a', role: 'assistant' as const, content: 'earlier answer', timestamp: 0 },
    ],
  };
  let state = chatReducer(prior, chatStreamStarted({
    userMsg: { id: 'u1', role: 'user', content: 'hi', timestamp: 1 },
    assistantMsgs: [{ id: 'a1', role: 'assistant', content: '', personaId: 'p1', timestamp: 2 }],
    streamingPersonaId: 'p1',
  }));
  state = chatReducer(state, chatStreamFailed('boom'));
  assert.deepEqual(state.messages.map((m) => m.id), ['old-u', 'old-a', 'u1']);
});