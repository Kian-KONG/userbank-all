import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldOfferWebSearch, webSearchIntent } from '../../src/modules/agent/web-search-intent.js';

test('webSearchIntent skips greetings and persona identity', () => {
  assert.equal(webSearchIntent('你好'), 'skip');
  assert.equal(webSearchIntent('你是谁'), 'skip');
  assert.equal(webSearchIntent('介绍一下你自己'), 'skip');
  assert.equal(webSearchIntent('你怎么看供应链'), 'skip');
  assert.equal(webSearchIntent('a'), 'skip');
});

test('webSearchIntent marks recency and latin product names as likely', () => {
  assert.equal(webSearchIntent('skynomad 澎程汽车'), 'likely');
  assert.equal(webSearchIntent('小米澎程最新售价'), 'likely');
  assert.equal(webSearchIntent('SU7'), 'likely');
});

test('webSearchIntent is maybe for other knowledge misses', () => {
  assert.equal(webSearchIntent('澎程汽车怎么样'), 'maybe');
});

test('shouldOfferWebSearch skips persona turns and grounded non-likely turns', () => {
  assert.equal(shouldOfferWebSearch({ intent: 'skip', knowledgeMissed: true }), false);
  assert.equal(shouldOfferWebSearch({ intent: 'maybe', knowledgeMissed: false }), false);
  assert.equal(shouldOfferWebSearch({ intent: 'likely', knowledgeMissed: false }), true);
  assert.equal(shouldOfferWebSearch({ intent: 'maybe', knowledgeMissed: true }), true);
  assert.equal(shouldOfferWebSearch({ intent: 'likely', knowledgeMissed: true }), true);
});
