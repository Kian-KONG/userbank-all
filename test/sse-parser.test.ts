import assert from 'node:assert/strict';
import test from 'node:test';
import { parseChatSSE, type SSEToolEvent } from '../src/services/sse-parser.ts';

function sseResponse(text: string): Response {
  return new Response(text);
}

test('parseChatSSE collects chunks, meta and result', async () => {
  const chunks: Array<[string, string | undefined]> = [];
  const metas: Array<{ personaId?: string }> = [];
  const body = [
    'event: meta\ndata: {"conversationId":"c1","title":"Hello","personaId":"p1"}\n\n',
    'data: {"chunk":"Hel","personaId":"p1"}\n\n',
    'data: {"chunk":"lo"}\n\n',
    'event: meta\ndata: {"personaId":"p1","citations":[{"id":"r1","title":"Doc","url":"https://x/1"}]}\n\n',
    'event: persona_done\ndata: {"personaId":"p1","usage":{"prompt_tokens":1,"completion_tokens":2,"total_tokens":3}}\n\n',
    'event: result\ndata: {"citations":[{"id":"r1","title":"Doc"}],"usage":{"prompt_tokens":1,"completion_tokens":2,"total_tokens":3}}\n\n',
    'data: [DONE]\n\n',
  ].join('');
  const result = await parseChatSSE(
    sseResponse(body),
    (chunk, personaId) => chunks.push([chunk, personaId]),
    undefined,
    (meta) => metas.push(meta),
  );
  assert.equal(result.answer, 'Hello');
  assert.equal(result.conversationId, 'c1');
  assert.equal(result.title, 'Hello');
  assert.deepEqual(chunks, [['Hel', 'p1'], ['lo', 'p1']]);
  // The first meta carries the conversation id/title; the second the citations.
  assert.equal(metas.length, 2);
  assert.equal(metas[0].personaId, 'p1');
  assert.equal(metas[1].personaId, 'p1');
  assert.equal(result.citations.length, 1);
  assert.equal(result.usage.total_tokens, 3);
  assert.equal(result.personaResults.length, 1);
  assert.equal(result.personaResults[0].answer, 'Hello');
});

test('parseChatSSE forwards tool events with parsed citations', async () => {
  const events: SSEToolEvent[] = [];
  const body = [
    'event: tool_start\ndata: {"name":"web_search","args":{"query":"q"}}\n\n',
    'event: tool_result\ndata: {"name":"web_search","ok":true,"summary":"s","citations":[{"id":"w1","title":"Web","url":"https://web/1"},"bad-item"]}\n\n',
  ].join('');
  await parseChatSSE(sseResponse(body), undefined, undefined, undefined, (e) => events.push(e));
  assert.equal(events.length, 2);
  assert.equal(events[0].type, 'start');
  assert.equal(events[1].type, 'result');
  assert.deepEqual(events[1].citations?.map((c) => c.id), ['w1']);
});

test('parseChatSSE throws a non-retriable error for server error events', async () => {
  const body = 'event: error\ndata: {"error":"LLM upstream failed","dependency":"llm"}\n\n';
  await assert.rejects(
    parseChatSSE(sseResponse(body)),
    (error: unknown) => {
      const appError = error as { message: string; retriable: boolean; code: string };
      assert.match(appError.message, /LLM upstream failed/);
      assert.equal(appError.retriable, false);
      assert.equal(appError.code, 'server');
      return true;
    },
  );
});

test('parseChatSSE throws a non-retriable error for an empty body', async () => {
  await assert.rejects(
    parseChatSSE(new Response(null)),
    (error: unknown) => (error as { retriable: boolean }).retriable === false,
  );
});

test('parseChatSSE skips unparseable data lines', async () => {
  const body = 'data: {broken json}\n\ndata: {"chunk":"ok"}\n\n';
  const result = await parseChatSSE(sseResponse(body));
  assert.equal(result.answer, 'ok');
});