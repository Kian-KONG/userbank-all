import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOverallScore,
  finalizeEvaluation,
  parseEvaluationFromLlm,
} from '../../src/modules/product/evaluation.js';

test('computeOverallScore uses seed weighting formula', () => {
  const score = computeOverallScore({
    firstImpression: { score: 8, maxScore: 10, notes: '' },
    willingnessToPay: { score: 9, maxScore: 10, notes: '' },
  });

  assert.equal(score, 8.7);
});

test('parseEvaluationFromLlm parses seed-shaped JSON block', () => {
  const fullText = `First Impression looks strong.

\`\`\`json
{
  "firstImpression": { "score": 8, "maxScore": 10, "notes": "Strong fit" },
  "willingnessToPay": { "score": 9, "maxScore": 10, "notes": "Premium buyer" },
  "summary": "Promising concept",
  "overallScore": 8.7
}
\`\`\``;

  const { outputText, evaluation } = parseEvaluationFromLlm(fullText);

  assert.match(outputText, /First Impression looks strong/);
  assert.ok(!('raw' in evaluation));
  assert.equal(evaluation.overallScore, 8.7);
  assert.equal(evaluation.firstImpression?.score, 8);
  assert.equal(evaluation.willingnessToPay?.score, 9);
});

test('finalizeEvaluation enriches persona metadata', () => {
  const result = finalizeEvaluation(
    {
      firstImpression: { score: 7, maxScore: 10, notes: 'ok' },
      willingnessToPay: { score: 8, maxScore: 10, notes: 'ok' },
      summary: 'Good',
    },
    {
      id: 'persona-1',
      name: 'Alexander Schmidt',
      context: { category: 'Demanding Achiever' },
    },
  );

  assert.equal(result.personaId, 'persona-1');
  assert.equal(result.personaName, 'Alexander Schmidt');
  assert.equal(result.category, 'Demanding Achiever');
  assert.equal(result.overallScore, 7.7);
});
