import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSeedPersonaNews } from '../../src/modules/persona/persona-news-seed.service.js';

const baseDate = new Date('2026-06-10T12:00:00.000Z');

test('buildSeedPersonaNews generates two privacy-safe B2C news items', () => {
  const items = buildSeedPersonaNews({
    id: 'org-a::seed-b2c-alexander-schmidt',
    name: 'Alexander Schmidt',
    traits: {
      segment: 'B2C',
      category: 'Demanding Achiever',
      hobby: 'Smart home systems and automation, cycling',
      consumptionBehavior: 'High-value-oriented consumer focused on technical capability.',
    },
  }, baseDate);

  assert.equal(items.length, 2);
  assert.equal(items.every((item) => item.provider === 'seed'), true);
  assert.match(items[0].title, /BCG Lifestyle Trend 2025/i);
  assert.match(items[1].title, /Commercial Report/i);
  assert.doesNotMatch(items[0].title, /Alexander Schmidt/i);
  assert.doesNotMatch(items[1].snippet, /Alexander Schmidt/i);
  assert.match(items[0].snippet, /Anonymized segment view/i);
});

test('buildSeedPersonaNews generates two B2B industry news items', () => {
  const items = buildSeedPersonaNews({
    id: 'org-a::seed-b2b-dealer-john',
    name: 'Dealer John',
    traits: {
      segment: 'B2B',
      category: 'Regional dealer',
      industrySector: 'HVAC Distribution and Installation',
      strategicPriorities: 'Maintain product margin above 25%; reduce return rates.',
    },
  }, baseDate);

  assert.equal(items.length, 2);
  assert.match(items[0].title, /Commercial Report 2025/i);
  assert.match(items[1].title, /BCG B2B Trend 2025/i);
  assert.doesNotMatch(items[0].title, /Dealer John/i);
});

test('seed persona news ids are deterministic', () => {
  const items = buildSeedPersonaNews({
    id: 'org-a::seed-b2c-julia-fischer',
    name: 'Julia Fischer',
    traits: { segment: 'B2C', category: 'Informed Pragmatist' },
  }, baseDate);

  assert.equal(items[0].id, 'org-a::seed-b2c-julia-fischer::seed-news::lifestyle-trend-2025');
  assert.equal(items[1].id, 'org-a::seed-b2c-julia-fischer::seed-news::commercial-report-2025');
});
