import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBoschAigcApiKey, resolveAllBoschAigcKeys } from '../../src/config/bosch-aigc-key.js';

function withEnv(
  values: { bosch?: string; llm?: string },
  fn: () => void,
): void {
  const prev = {
    BOSCH_AIGC_API_KEY: process.env.BOSCH_AIGC_API_KEY,
    LLM_API_KEY: process.env.LLM_API_KEY,
  };
  delete process.env.BOSCH_AIGC_API_KEY;
  delete process.env.LLM_API_KEY;
  if (values.bosch !== undefined) process.env.BOSCH_AIGC_API_KEY = values.bosch;
  if (values.llm !== undefined) process.env.LLM_API_KEY = values.llm;
  try {
    fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test('unified key is used for llm when no override', () => {
  withEnv({ bosch: 'unified' }, () => {
    assert.equal(resolveBoschAigcApiKey('llm'), 'unified');
    assert.equal(resolveBoschAigcApiKey(), 'unified');
  });
});

test('LLM_API_KEY override wins over unified key', () => {
  withEnv({ bosch: 'unified', llm: 'override-llm' }, () => {
    assert.equal(resolveBoschAigcApiKey('llm'), 'override-llm');
  });
});

test('empty override falls back to unified key', () => {
  withEnv({ bosch: 'unified', llm: '' }, () => {
    assert.equal(resolveBoschAigcApiKey('llm'), 'unified');
  });
});

test('resolveAllBoschAigcKeys returns llm only', () => {
  withEnv({ bosch: 'unified', llm: 'llm-only' }, () => {
    assert.deepEqual(resolveAllBoschAigcKeys(), { llm: 'llm-only' });
  });
});

test('no keys configured returns undefined', () => {
  withEnv({}, () => {
    assert.equal(resolveBoschAigcApiKey('llm'), undefined);
  });
});
