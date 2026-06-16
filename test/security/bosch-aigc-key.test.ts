import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBoschAigcApiKey } from '../../src/config/bosch-aigc-key.js';

interface Setup {
  bosch?: string;
  embedding?: string;
  reranker?: string;
  llm?: string;
}

function withEnv(values: Setup, run: () => void): void {
  const prev: Record<string, string | undefined> = {
    BOSCH_AIGC_API_KEY: process.env.BOSCH_AIGC_API_KEY,
    EMBEDDING_API_KEY: process.env.EMBEDDING_API_KEY,
    RERANKER_API_KEY: process.env.RERANKER_API_KEY,
    LLM_API_KEY: process.env.LLM_API_KEY,
  };
  delete process.env.BOSCH_AIGC_API_KEY;
  delete process.env.EMBEDDING_API_KEY;
  delete process.env.RERANKER_API_KEY;
  delete process.env.LLM_API_KEY;
  if (values.bosch !== undefined) process.env.BOSCH_AIGC_API_KEY = values.bosch;
  if (values.embedding !== undefined) process.env.EMBEDDING_API_KEY = values.embedding;
  if (values.reranker !== undefined) process.env.RERANKER_API_KEY = values.reranker;
  if (values.llm !== undefined) process.env.LLM_API_KEY = values.llm;
  try {
    run();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test('returns undefined when no env var is set', () => {
  withEnv({}, () => {
    assert.equal(resolveBoschAigcApiKey(), undefined);
  });
});

test('returns empty string when explicitly set to empty (treated as unset)', () => {
  // The user might leave a key unset in .env.example (empty value). We treat
  // empty strings as "not configured" so the caller can decide whether to
  // fail-fast (env.ts does, via z.string()).
  withEnv({ bosch: '' }, () => {
    assert.equal(resolveBoschAigcApiKey(), undefined);
  });
});

test('returns unified key when only BOSCH_AIGC_API_KEY is set', () => {
  withEnv({ bosch: 'unified-key' }, () => {
    assert.equal(resolveBoschAigcApiKey(), 'unified-key');
  });
});

test('per-client override wins over unified key', () => {
  withEnv({ bosch: 'unified', embedding: 'override-embed' }, () => {
    assert.equal(resolveBoschAigcApiKey('embedding'), 'override-embed');
  });
});

test('per-client override on reranker wins over unified key', () => {
  withEnv({ bosch: 'unified', reranker: 'override-rerank' }, () => {
    assert.equal(resolveBoschAigcApiKey('reranker'), 'override-rerank');
  });
});

test('per-client override on llm wins over unified key', () => {
  withEnv({ bosch: 'unified', llm: 'override-llm' }, () => {
    assert.equal(resolveBoschAigcApiKey('llm'), 'override-llm');
  });
});

test('falls back to unified key when no per-client override', () => {
  withEnv({ bosch: 'unified' }, () => {
    assert.equal(resolveBoschAigcApiKey('embedding'), 'unified');
    assert.equal(resolveBoschAigcApiKey('reranker'), 'unified');
    assert.equal(resolveBoschAigcApiKey('llm'), 'unified');
  });
});

test('falls back to unified key when per-client is set to empty string', () => {
  withEnv({ bosch: 'unified', embedding: '' }, () => {
    assert.equal(resolveBoschAigcApiKey('embedding'), 'unified');
  });
});

test('per-client keys are independent (no cross-pollination)', () => {
  withEnv({ embedding: 'embed-only', reranker: 'rerank-only', llm: 'llm-only' }, () => {
    assert.equal(resolveBoschAigcApiKey('embedding'), 'embed-only');
    assert.equal(resolveBoschAigcApiKey('reranker'), 'rerank-only');
    assert.equal(resolveBoschAigcApiKey('llm'), 'llm-only');
  });
});

test('per-client keys used as fallback when no unified key is set', () => {
  // Pre-migration behavior: each client has its own key. Still supported.
  withEnv({ embedding: 'embed-only' }, () => {
    assert.equal(resolveBoschAigcApiKey('embedding'), 'embed-only');
    assert.equal(resolveBoschAigcApiKey('reranker'), undefined);
  });
});
