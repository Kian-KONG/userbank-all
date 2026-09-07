import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ChatMessage } from '../../src/modules/chat/types.js';
import type { RagRetrieveResult } from '../../src/modules/rag/rag.client.js';
import {
  buildRewritePrompt,
  canSkipRewriteLlm,
  extractRewriteHistory,
  isChitChat,
  mergeRetrieveResults,
  parseRewritePayload,
  planRetrievalQuery,
  uniqueRetrieveQueries,
} from '../../src/modules/chat/query-rewrite.js';

describe('isChitChat', () => {
  it('matches greetings and thanks', () => {
    assert.equal(isChitChat('你好'), true);
    assert.equal(isChitChat('谢谢！'), true);
    assert.equal(isChitChat('ok'), true);
    assert.equal(isChitChat('Thanks'), true);
  });

  it('does not match knowledge questions', () => {
    assert.equal(isChitChat('那这个 NPS 是多少'), false);
    assert.equal(isChitChat('Bosch 2024 user study'), false);
  });
});

describe('canSkipRewriteLlm', () => {
  it('skips a complete first-turn question without deixis', () => {
    assert.equal(canSkipRewriteLlm('Bosch 2024 user study NPS trend', []), true);
  });

  it('rewrites short or deictic questions even without history', () => {
    assert.equal(canSkipRewriteLlm('这个怎么样', []), false);
    assert.equal(canSkipRewriteLlm('NPS?', []), false);
  });

  it('rewrites when conversation history exists', () => {
    assert.equal(canSkipRewriteLlm('那这个呢', [
      { role: 'user', text: 'Bosch 2024 user study NPS' },
      { role: 'assistant', text: 'NPS was 42' },
    ]), false);
  });
});

describe('extractRewriteHistory', () => {
  it('drops the latest user turn and keeps the previous user/assistant texts', () => {
    const messages: ChatMessage[] = [
      { role: 'system', content: 'ignore me' },
      { role: 'user', content: 'Bosch 2024 NPS' },
      { role: 'assistant', content: 'NPS was 42' },
      { role: 'user', content: '那这个呢' },
    ];
    assert.deepEqual(extractRewriteHistory(messages), [
      { role: 'user', text: 'Bosch 2024 NPS' },
      { role: 'assistant', text: 'NPS was 42' },
    ]);
  });
});

describe('parseRewritePayload', () => {
  it('keeps a standalone retrieve query and unique paraphrases', () => {
    const parsed = parseRewritePayload({
      retrieve: true,
      query: 'Bosch 2024 NPS',
      paraphrases: ['Bosch 2024 NPS', '  2024 Bosch NPS  ', ''],
    }, '那这个呢');
    assert.equal(parsed.retrieve, true);
    assert.equal(parsed.query, 'Bosch 2024 NPS');
    assert.deepEqual(parsed.paraphrases, ['2024 Bosch NPS']);
    assert.equal(parsed.source, 'rewrite');
  });

  it('skips retrieve for greetings', () => {
    const parsed = parseRewritePayload({ retrieve: false, query: '', paraphrases: ['x'] }, '你好');
    assert.equal(parsed.retrieve, false);
    assert.equal(parsed.query, '你好');
    assert.deepEqual(parsed.paraphrases, []);
    assert.equal(parsed.source, 'skip');
  });

  it('falls back to the original question on invalid JSON', () => {
    const parsed = parseRewritePayload(null, '原始问题');
    assert.equal(parsed.retrieve, true);
    assert.equal(parsed.query, '原始问题');
    assert.equal(parsed.source, 'original');
  });

  it('falls back when retrieve is true but query is empty', () => {
    const parsed = parseRewritePayload({ retrieve: true, query: '  ' }, '原始问题');
    assert.equal(parsed.query, '原始问题');
    assert.equal(parsed.source, 'original');
  });
});

describe('uniqueRetrieveQueries', () => {
  it('uses only the primary query when multi-query is off', () => {
    assert.deepEqual(uniqueRetrieveQueries({
      retrieve: true,
      query: 'Bosch NPS',
      paraphrases: ['NPS Bosch 2024'],
      source: 'rewrite',
    }, false, 3), ['Bosch NPS']);
  });

  it('prepends the primary query and caps paraphrases', () => {
    assert.deepEqual(uniqueRetrieveQueries({
      retrieve: true,
      query: 'q1',
      paraphrases: ['q2', 'q3', 'q4'],
      source: 'rewrite',
    }, true, 3), ['q1', 'q2', 'q3']);
  });
});

function hit(
  id: string,
  score: number,
  extra: Partial<RagRetrieveResult['chunks'][number]> = {},
): RagRetrieveResult['chunks'][number] {
  return {
    chunkId: id,
    documentId: `doc-${id}`,
    pageNumber: 1,
    text: extra.text ?? id,
    score,
    ...extra,
  };
}

function retrieveResult(chunks: RagRetrieveResult['chunks'], evidence: RagRetrieveResult['evidence'] = 'grounded'): RagRetrieveResult {
  return {
    chunks,
    citations: chunks.map((chunk) => ({
      id: chunk.documentId,
      title: chunk.filename ?? chunk.documentId,
      snippet: chunk.text.slice(0, 200),
      score: chunk.score,
    })),
    evidence,
    reranked: false,
  };
}

describe('mergeRetrieveResults', () => {
  it('dedupes by chunkId and ranks with RRF', () => {
    const a = retrieveResult([hit('a', 0.9), hit('b', 0.8), hit('c', 0.7)]);
    const b = retrieveResult([hit('b', 0.99), hit('d', 0.5), hit('a', 0.4)]);
    const merged = mergeRetrieveResults([a, b], 3);
    assert.deepEqual(merged.chunks.map((chunk) => chunk.chunkId), ['b', 'a', 'd']);
    assert.equal(merged.chunks[0]?.score, 0.99);
    assert.equal(merged.evidence, 'grounded');
  });

  it('keeps a single result unchanged besides topK', () => {
    const one = retrieveResult([hit('a', 0.4), hit('b', 0.3), hit('c', 0.2)]);
    const merged = mergeRetrieveResults([one], 2);
    assert.deepEqual(merged.chunks.map((chunk) => chunk.chunkId), ['a', 'b']);
    assert.equal(merged.evidence, 'low_evidence');
  });

  it('recomputes score-aware evidence when merging multiple results', () => {
    const a = retrieveResult([
      hit('a', 0.9, { denseScore: 0.4, scoreKind: 'rrf' }),
      hit('b', 0.8, { denseScore: 0.3, scoreKind: 'rrf' }),
    ], 'grounded');
    const b = retrieveResult([
      hit('c', 0.7, { denseScore: 0.2, scoreKind: 'rrf' }),
    ], 'low_evidence');
    const merged = mergeRetrieveResults([a, b], 3);
    assert.equal(merged.evidence, 'low_evidence');
  });

  it('does not keep sidecar grounded when the merged result has no chunks', () => {
    const empty = retrieveResult([], 'grounded');
    const merged = mergeRetrieveResults([empty], 5);
    assert.equal(merged.chunks.length, 0);
    assert.equal(merged.evidence, 'abstain');
  });
});

describe('planRetrievalQuery', () => {
  it('returns the original question when rewrite is disabled', async () => {
    let called = 0;
    const plan = await planRetrievalQuery({
      question: '那这个呢',
      messages: [{ role: 'user', content: '那这个呢' }],
      rewriteEnabled: false,
      completeJson: async () => {
        called += 1;
        return { choices: [{ message: { content: '{}' }, finish_reason: 'stop' }] };
      },
    });
    assert.equal(called, 0);
    assert.deepEqual(plan, {
      retrieve: true,
      query: '那这个呢',
      paraphrases: [],
      source: 'original',
    });
  });

  it('skips retrieve for chit-chat without calling the LLM', async () => {
    let called = 0;
    const plan = await planRetrievalQuery({
      question: '谢谢',
      messages: [{ role: 'user', content: '谢谢' }],
      rewriteEnabled: true,
      completeJson: async () => {
        called += 1;
        return { choices: [{ message: { content: '{}' }, finish_reason: 'stop' }] };
      },
    });
    assert.equal(called, 0);
    assert.equal(plan.retrieve, false);
    assert.equal(plan.source, 'chit_chat');
  });

  it('skips the LLM for a complete first-turn question', async () => {
    let called = 0;
    const plan = await planRetrievalQuery({
      question: 'Bosch 2024 user study NPS trend',
      messages: [{ role: 'user', content: 'Bosch 2024 user study NPS trend' }],
      rewriteEnabled: true,
      completeJson: async () => {
        called += 1;
        return { choices: [{ message: { content: '{}' }, finish_reason: 'stop' }] };
      },
    });
    assert.equal(called, 0);
    assert.equal(plan.query, 'Bosch 2024 user study NPS trend');
    assert.equal(plan.source, 'original');
  });

  it('rewrites follow-up questions from conversation history', async () => {
    const plan = await planRetrievalQuery({
      question: '那这个呢',
      messages: [
        { role: 'user', content: 'Bosch 2024 user study NPS' },
        { role: 'assistant', content: 'NPS was 42' },
        { role: 'user', content: '那这个呢' },
      ],
      rewriteEnabled: true,
      completeJson: async (messages) => {
        const user = messages.find((m) => m.role === 'user')?.content ?? '';
        assert.match(user, /那这个呢/);
        assert.match(user, /Bosch 2024 user study NPS/);
        return {
          choices: [{
            message: {
              content: '{"retrieve":true,"query":"Bosch 2024 user study NPS","paraphrases":["2024 Bosch NPS"]}',
            },
            finish_reason: 'stop',
          }],
        };
      },
    });
    assert.equal(plan.retrieve, true);
    assert.equal(plan.query, 'Bosch 2024 user study NPS');
    assert.deepEqual(plan.paraphrases, ['2024 Bosch NPS']);
    assert.equal(plan.source, 'rewrite');
  });

  it('falls open to the original question when rewrite fails', async () => {
    const plan = await planRetrievalQuery({
      question: '那这个呢',
      messages: [
        { role: 'user', content: 'Bosch NPS' },
        { role: 'assistant', content: '42' },
        { role: 'user', content: '那这个呢' },
      ],
      rewriteEnabled: true,
      completeJson: async () => {
        throw new Error('timeout');
      },
    });
    assert.equal(plan.retrieve, true);
    assert.equal(plan.query, '那这个呢');
    assert.equal(plan.source, 'original');
  });

  it('does not ask the rewrite LLM for paraphrases when multi-query is off', async () => {
    let system = '';
    await planRetrievalQuery({
      question: '那这个呢',
      messages: [
        { role: 'user', content: 'Bosch 2024 NPS' },
        { role: 'assistant', content: 'NPS was 42' },
        { role: 'user', content: '那这个呢' },
      ],
      rewriteEnabled: true,
      multiQueryEnabled: false,
      completeJson: async (messages) => {
        system = String(messages.find((m) => m.role === 'system')?.content ?? '');
        return {
          choices: [{
            message: { content: '{"retrieve":true,"query":"Bosch 2024 NPS"}' },
            finish_reason: 'stop',
          }],
        };
      },
    });
    assert.doesNotMatch(system, /paraphrases/);
    assert.equal(system.includes(buildRewritePrompt(false)), true);
  });

  it('asks for paraphrases only when multi-query is on', async () => {
    let system = '';
    await planRetrievalQuery({
      question: '那这个呢',
      messages: [
        { role: 'user', content: 'Bosch 2024 NPS' },
        { role: 'assistant', content: 'NPS was 42' },
        { role: 'user', content: '那这个呢' },
      ],
      rewriteEnabled: true,
      multiQueryEnabled: true,
      completeJson: async (messages) => {
        system = String(messages.find((m) => m.role === 'system')?.content ?? '');
        return {
          choices: [{
            message: { content: '{"retrieve":true,"query":"Bosch 2024 NPS","paraphrases":["2024 Bosch NPS"]}' },
            finish_reason: 'stop',
          }],
        };
      },
    });
    assert.match(system, /paraphrases/);
    assert.equal(system.includes(buildRewritePrompt(true)), true);
  });
});
