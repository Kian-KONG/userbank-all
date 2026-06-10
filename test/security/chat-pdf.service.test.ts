import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveConversationPdfStyleId } from '../../src/modules/chat/chat-pdf.service.js';

test('resolveConversationPdfStyleId prefers explicit conversation style', () => {
  assert.equal(resolveConversationPdfStyleId('interview_b2c', ['B2B']), 'interview_b2c');
  assert.equal(resolveConversationPdfStyleId('interview_b2b', ['B2C']), 'interview_b2b');
});

test('resolveConversationPdfStyleId infers B2C from persona segment when style is missing', () => {
  assert.equal(resolveConversationPdfStyleId(null, ['B2C']), 'interview_b2c');
  assert.equal(resolveConversationPdfStyleId(undefined, [undefined, 'B2C']), 'interview_b2c');
});

test('resolveConversationPdfStyleId infers B2B from persona segment when style is missing', () => {
  assert.equal(resolveConversationPdfStyleId(null, ['B2B']), 'interview_b2b');
});

test('resolveConversationPdfStyleId falls back to B2B for mixed or missing segments', () => {
  assert.equal(resolveConversationPdfStyleId(null, ['B2B', 'B2C']), 'interview_b2b');
  assert.equal(resolveConversationPdfStyleId(null, []), 'interview_b2b');
});
