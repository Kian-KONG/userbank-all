import test from 'node:test';
import assert from 'node:assert/strict';
import type { LLMStreamResult } from '../../src/modules/chat/types.js';

const { wrapStreamWithMemory } = await import('../../src/modules/chat/chat.service.js');

function makeUpstream(): { result: LLMStreamResult; state: { aborted: boolean; cancelled: boolean } } {
  const state = { aborted: false, cancelled: false };
  const stream = new ReadableStream<string>({
    start(controller) {
      controller.enqueue('partial answer');
      // Never closes on its own: only cancellation can end it.
    },
    cancel() {
      state.cancelled = true;
    },
  });
  return {
    result: {
      stream,
      abort: () => { state.aborted = true; },
      usage: null,
    },
    state,
  };
}

test('cancelling the wrapped stream aborts the upstream LLM request', async () => {
  const { result: upstream, state } = makeUpstream();
  const wrapped = wrapStreamWithMemory(upstream, 'conv-1', 'question', []);

  const reader = wrapped.stream.getReader();
  const first = await reader.read();
  assert.equal(first.value, 'partial answer');
  assert.equal(state.aborted, false);

  // Simulates the SSE helper cancelling on client disconnect. cancel() must
  // not leave a rejected promise (reader lock) and must abort the upstream.
  await reader.cancel();
  assert.equal(state.aborted, true);
  assert.equal(state.cancelled, true);
});

test('aborting the wrapped result aborts upstream and is idempotent', async () => {
  const { result: upstream, state } = makeUpstream();
  const wrapped = wrapStreamWithMemory(upstream, 'conv-1', 'question', []);

  wrapped.abort();
  wrapped.abort();
  assert.equal(state.aborted, true);

  // Drain whatever the wrapper surfaces; it must settle, not hang.
  const reader = wrapped.stream.getReader();
  await reader.read().catch(() => ({ done: true, value: undefined }));
});

test('wrapped result exposes live usage from the upstream getter', async () => {
  const usage = { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 };
  let current: LLMStreamResult['usage'] = null;
  const upstream: LLMStreamResult = {
    stream: new ReadableStream<string>({
      start(controller) { controller.close(); },
    }),
    abort: () => {},
    get usage() { return current; },
  };
  const wrapped = wrapStreamWithMemory(upstream, 'conv-1', 'question', []);
  assert.equal(wrapped.usage, null);
  current = usage;
  assert.deepEqual(wrapped.usage, usage);
});