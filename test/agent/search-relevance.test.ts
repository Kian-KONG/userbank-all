import test from 'node:test';
import assert from 'node:assert/strict';
import { filterRelevantHits, queryTokens } from '../../src/modules/agent/search-relevance.js';

test('queryTokens keeps distinctive latin and CJK terms', () => {
  const tokens = queryTokens('skynomad 澎程汽车');
  assert.ok(tokens.includes('skynomad'));
  assert.ok(tokens.includes('澎程'));
  assert.ok(!tokens.includes('汽车'));
});

test('filterRelevantHits drops Bing-style junk and keeps SkyNomad pages', () => {
  const hits = filterRelevantHits('skynomad 澎程汽车', [
    { title: 'USPS.com® - USPS Tracking®', url: 'https://tools.usps.com/go/TrackConfirmAction', snippet: 'Enter your tracking number' },
    { title: '知乎', url: 'https://www.zhihu.com/', snippet: '有问题，就会有答案' },
    { title: '小米澎程N90 Max', url: 'https://www.xiaomiev.com/skynomad/n90', snippet: '小米第二款汽车系列 SkyNomad' },
  ]);
  assert.equal(hits.length, 1);
  assert.equal(hits[0]?.url, 'https://www.xiaomiev.com/skynomad/n90');
});
