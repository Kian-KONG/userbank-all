import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyRagEvidence,
  evidenceFromChunks,
  knowledgePromptForEvidence,
  KNOWLEDGE_GROUNDING_PROMPT,
} from '../../src/modules/chat/rag-grounding.js';
import { formatRAGSection } from '../../src/modules/chat/context-builder.js';

describe('classifyRagEvidence', () => {
  it('uses a survey table with rows as grounded even without chunks', () => {
    assert.equal(classifyRagEvidence({ chunkCount: 0, hasSurveyTable: true }), 'grounded');
  });

  it('does not treat an empty survey table as grounded', () => {
    assert.equal(classifyRagEvidence({ chunkCount: 0, hasSurveyTable: false }), 'abstain');
    assert.equal(classifyRagEvidence({
      chunkCount: 1,
      hasSurveyTable: false,
      chunks: [{ score: 0.9, denseScore: 0.9 }],
    }), 'low_evidence');
  });

  it('empty retrieve is abstain even if sidecar label is missing', () => {
    assert.equal(classifyRagEvidence({
      chunkCount: 0,
      retrieveEvidence: 'grounded',
    }), 'abstain');
  });

  it('classifies from chunk scores instead of a stale sidecar label', () => {
    assert.equal(classifyRagEvidence({
      chunkCount: 3,
      retrieveEvidence: 'low_evidence',
      chunks: [
        { score: 0.9, reranked: true },
        { score: 0.8, reranked: true },
        { score: 0.7, reranked: true },
      ],
    }), 'grounded');
  });

  it('falls back to score-aware labels', () => {
    assert.equal(classifyRagEvidence({ chunkCount: 0 }), 'abstain');
    assert.equal(classifyRagEvidence({
      chunkCount: 1,
      chunks: [{ score: 0.9, denseScore: 0.9 }],
    }), 'low_evidence');
    assert.equal(classifyRagEvidence({
      chunkCount: 2,
      chunks: [
        { score: 0.9, denseScore: 0.4 },
        { score: 0.8, denseScore: 0.3 },
      ],
    }), 'low_evidence');
    assert.equal(classifyRagEvidence({
      chunkCount: 2,
      chunks: [
        { score: 0.9, denseScore: 0.6 },
        { score: 0.8, denseScore: 0.4 },
      ],
    }), 'grounded');
    assert.equal(classifyRagEvidence({ chunkCount: 2 }), 'low_evidence');
  });
});

describe('evidenceFromChunks', () => {
  it('uses rerank score when reranked and ignores RRF', () => {
    assert.equal(evidenceFromChunks([
      { score: 0.9, scoreKind: 'rrf', denseScore: 0.2 },
      { score: 0.8, scoreKind: 'rrf', denseScore: 0.1 },
    ]), 'low_evidence');
    assert.equal(evidenceFromChunks([
      { score: 0.62, reranked: true, denseScore: 0.2 },
      { score: 0.41, scoreKind: 'rerank', denseScore: 0.1 },
    ]), 'grounded');
  });
});

describe('knowledgePromptForEvidence', () => {
  it('always forbids inventing document facts and numbers', () => {
    const prompt = knowledgePromptForEvidence('abstain');
    assert.match(prompt, /say you do not know/i);
    assert.match(prompt, /Do not invent/);
    assert.match(prompt, /persona_knowledge/);
    assert.match(prompt, /tool_results/);
    assert.match(prompt, /verbatim/);
    assert.match(prompt, /percentage|price|date|sample size/i);
    assert.equal(prompt.includes(KNOWLEDGE_GROUNDING_PROMPT), true);
  });

  it('treats tool_results as a valid web-search source', () => {
    const prompt = knowledgePromptForEvidence('abstain');
    assert.match(prompt, /valid source/i);
    assert.match(prompt, /web search/i);
    assert.match(prompt, /tool_results/);
  });

  it('abstain extra withholds document facts and allows web tool_results', () => {
    const prompt = knowledgePromptForEvidence('abstain');
    assert.match(prompt, /no knowledge_base hits/i);
    assert.match(prompt, /tool_results/);
    assert.match(prompt, /valid source/i);
    assert.match(prompt, /do not state document or survey facts/i);
  });
});

describe('formatRAGSection', () => {
  it('emits an empty knowledge_base when the evidence gate abstains', () => {
    const xml = formatRAGSection([], { evidence: 'abstain' });
    assert.match(xml, /evidence="abstain"/);
    assert.match(xml, /No retrieved passages passed the evidence gate/);
  });

  it('keeps chunks when grounded', () => {
    const xml = formatRAGSection(['Paris is the capital'], { evidence: 'grounded' });
    assert.match(xml, /evidence="grounded"/);
    assert.match(xml, /Paris is the capital/);
  });
});
