import test from 'node:test';
import assert from 'node:assert/strict';
import { extractJsonObject } from '../../src/modules/agent/parse-json.js';
import { parseToolDecision } from '../../src/modules/agent/loop.js';

test('extractJsonObject reads a raw object', () => {
  const parsed = extractJsonObject('{"action":"final"}');
  assert.deepEqual(parsed, { action: 'final' });
});

test('extractJsonObject reads a fenced object and ignores prose', () => {
  const parsed = extractJsonObject('Sure.\n```json\n{"action":"tool","name":"web_search","args":{"query":"bosch"}}\n```\n');
  assert.equal(parsed?.action, 'tool');
  assert.equal(parsed?.name, 'web_search');
});

test('parseToolDecision falls back to final on invalid payloads', () => {
  assert.deepEqual(parseToolDecision(null), { action: 'final' });
  assert.deepEqual(parseToolDecision({ action: 'nope' }), { action: 'final' });
  assert.deepEqual(parseToolDecision({ action: 'tool' }), { action: 'final' });
  assert.deepEqual(
    parseToolDecision({ action: 'tool', name: 'web_search', args: { query: 'x' } }),
    { action: 'tool', name: 'web_search', args: { query: 'x' } },
  );
});
