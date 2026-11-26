import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GENERATE_PROMPT_SYSTEM,
  RESPONSE_KERNEL_RULES,
  composeIdentitySystemPrompt,
  formatLatentAxes,
} from '../../src/modules/persona/persona-prompt.js';
import { toPersonaRuntime, DEFAULT_PERSONA_TEMPERATURE } from '../../src/modules/persona/persona-runtime.js';
import { INTERVIEW_PROMPT, PRODUCT_EVAL_PROMPT, B2C_PROMPT, B2B_PROMPT } from '../../src/plugins/db/seed-prompts.js';
import { parseEvaluationFromLlm } from '../../src/modules/product/evaluation.js';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

test('composeIdentitySystemPrompt includes latent axes and stochastic kernel', () => {
  const prompt = composeIdentitySystemPrompt({
    name: 'Anna Becker',
    segmentLabel: 'B2C (consumer)',
    profileLines: ['- Profession: Project manager'],
    latentAxes: { riskAversion: 'medium', priceSensitivity: 'high' },
  });

  assert.match(prompt, /You are Anna Becker/);
  assert.match(prompt, /Latent axes/);
  assert.match(prompt, /riskAversion: medium/);
  assert.match(prompt, /Response kernel/);
  assert.doesNotMatch(prompt, /firm stance/);
  assert.doesNotMatch(prompt, /decision framework/);
});

test('formatLatentAxes falls back to defaults', () => {
  const text = formatLatentAxes({});
  assert.match(text, /techTrust: medium/);
});

test('toPersonaRuntime strips the row down to the chat/product contract', () => {
  const runtime = toPersonaRuntime({
    id: 'p1',
    name: 'Anna',
    systemPrompt: 'You are Anna.',
    temperature: 0,
    groupId: 'org',
    userId: 'user',
    source: 'seed',
    traits: { segment: 'B2C', category: 'Informed Pragmatist' },
  });

  assert.equal(runtime.temperature, DEFAULT_PERSONA_TEMPERATURE);
  assert.equal(runtime.segment, 'B2C');
  assert.equal(runtime.category, 'Informed Pragmatist');
  assert.equal(runtime.systemPrompt, 'You are Anna.');
});

test('interview and product eval styles no longer demand decisive answers', () => {
  assert.match(INTERVIEW_PROMPT, /uncertainty/);
  assert.doesNotMatch(INTERVIEW_PROMPT, /Maintain a consistent and firm stance/);
  assert.match(PRODUCT_EVAL_PROMPT, /one draw/);
  assert.doesNotMatch(PRODUCT_EVAL_PROMPT, /do not be ambiguous/i);
  assert.match(B2C_PROMPT, /latentAxes/);
  assert.match(B2B_PROMPT, /latentAxes/);
  assert.match(GENERATE_PROMPT_SYSTEM, /Response kernel/);
  assert.match(RESPONSE_KERNEL_RULES, /not a fixed answer vector/);
});

test('product eval JSON still parses after notes wording change', () => {
  const fullText = `First Impression looks strong.

\`\`\`json
{
  "firstImpression": { "score": 8, "maxScore": 10, "notes": "Strong fit" },
  "willingnessToPay": { "score": 9, "maxScore": 10, "notes": "Premium buyer; might drift to 8 if asked again" },
  "summary": "Promising concept",
  "overallScore": 8.7
}
\`\`\``;

  const { evaluation } = parseEvaluationFromLlm(fullText);
  assert.ok(!('raw' in evaluation));
  assert.equal(evaluation.overallScore, 8.7);
  assert.equal(evaluation.willingnessToPay?.score, 9);
});

test('hc-emea seed personas include latent axes and response kernel', () => {
  const built = JSON.parse(readFileSync(join(root, 'seed/packs/hc-emea/seed-personas.json'), 'utf8')) as {
    personas: Array<{ systemPrompt: string; traits?: { latentAxes?: Record<string, string> } }>;
  };
  assert.ok(built.personas.length > 0);
  for (const persona of built.personas) {
    assert.match(persona.systemPrompt, /Latent axes/);
    assert.match(persona.systemPrompt, /Response kernel/);
    assert.doesNotMatch(persona.systemPrompt, /use the profile below as your decision framework/);
    assert.ok(persona.traits?.latentAxes?.techTrust);
  }
});
