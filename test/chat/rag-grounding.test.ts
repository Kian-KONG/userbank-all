import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyRagEvidence,
  knowledgePromptForEvidence,
  KNOWLEDGE_GROUNDING_PROMPT,
} from '../../src/modules/chat/rag-grounding.js';
import { formatRAGSection } from '../../src/modules/chat/context-builder.js';

describe('classifyRagEvidence', () => {
  it('uses survey table as grounded even without chunks', () => {
    assert.equal(classifyRagEvidence({ chunkCount: 0, hasSurveyTable: true }), 'grounded');
  });

  it('empty retrieve is abstain even if sidecar label is missing', () => {
    assert.equal(classifyRagEvidence({
      chunkCount: 0,
      retrieveEvidence: 'grounded',
    }), 'abstain');
  });

  it('keeps sidecar low_evidence / grounded when chunks exist', () => {
    assert.equal(classifyRagEvidence({
      chunkCount: 3,
      retrieveEvidence: 'low_evidence',
    }), 'low_evidence');
  });

  it('falls back to chunk count', () => {
    assert.equal(classifyRagEvidence({ chunkCount: 0 }), 'abstain');
    assert.equal(classifyRagEvidence({ chunkCount: 1 }), 'low_evidence');
    assert.equal(classifyRagEvidence({ chunkCount: 2 }), 'grounded');
  });
});

describe('knowledgePromptForEvidence', () => {
  it('always forbids inventing document facts', () => {
    const prompt = knowledgePromptForEvidence('abstain');
    assert.match(prompt, /say you do not know/i);
    assert.match(prompt, /Do not invent/);
    assert.equal(prompt.includes(KNOWLEDGE_GROUNDING_PROMPT), true);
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
