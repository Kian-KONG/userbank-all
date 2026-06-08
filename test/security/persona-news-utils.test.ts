import test from 'node:test';
import assert from 'node:assert/strict';
import { env } from '../../src/config/env.js';
import { buildSearchQuery, sortAndLimitResults } from '../../src/modules/persona/news/news.utils.js';
import type { Persona } from '../../src/modules/persona/persona.service.js';
import type { SearchResult } from '../../src/modules/persona/news/news.types.js';

test('buildSearchQuery prefers explicit persona context newsQuery', () => {
  const persona = buildPersona({
    context: { newsQuery: '  custom query  ' },
  });

  const query = buildSearchQuery(persona);
  assert.equal(query, 'custom query');
});

test('buildSearchQuery derives query from persona fields when newsQuery is absent', () => {
  const persona = buildPersona({
    name: 'Ada Lovelace',
    description: 'Pioneer in computing',
    traits: {
      identity: 'research scientist',
      expertise: ['analytics', 'math'],
    },
    context: {
      aliases: ['A. Lovelace'],
      topics: ['ai', 'automation'],
    },
  });

  const query = buildSearchQuery(persona);
  assert.ok(query.includes('Ada Lovelace'));
  assert.ok(query.includes('research scientist'));
  assert.ok(query.includes('ai'));
  assert.ok(query.endsWith('latest news'));
});

test('sortAndLimitResults removes duplicates and strips URL hash fragments', () => {
  const results: SearchResult[] = [
    makeResult('A', 'https://example.com/post#section-1', '2025-01-01T00:00:00.000Z'),
    makeResult('A newer duplicate', 'https://example.com/post', '2025-02-01T00:00:00.000Z'),
    makeResult('B', 'https://example.com/other', '2025-03-01T00:00:00.000Z'),
    makeResult('', 'https://example.com/ignored', '2025-04-01T00:00:00.000Z'),
  ];

  const sorted = sortAndLimitResults(results);

  assert.equal(sorted.length, 2);
  assert.equal(sorted[0].url, 'https://example.com/other');
  assert.equal(sorted[1].url, 'https://example.com/post');
});

test('sortAndLimitResults enforces NEWS_DAILY_LIMIT cap', () => {
  const many = Array.from({ length: env.NEWS_DAILY_LIMIT + 5 }, (_, idx) =>
    makeResult(`Title ${idx}`, `https://example.com/${idx}`, `2025-03-${String((idx % 28) + 1).padStart(2, '0')}T00:00:00.000Z`),
  );

  const sorted = sortAndLimitResults(many);
  assert.equal(sorted.length, env.NEWS_DAILY_LIMIT);
});

function buildPersona(overrides: Partial<Persona>): Persona {
  return {
    id: 'persona-1',
    name: 'Persona',
    systemPrompt: '',
    description: '',
    model: 'deepseek-v4-pro',
    temperature: 0.7,
    avatar: null,
    traits: {},
    context: {},
    newsEnabled: true,
    source: 'user',
    groupId: 'org-a',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeResult(title: string, url: string, publishedAt: string): SearchResult {
  return {
    title,
    url,
    snippet: 'snippet',
    publishedAt,
    provider: 'exa',
    raw: {},
  };
}
