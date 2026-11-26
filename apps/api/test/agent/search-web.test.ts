import test from 'node:test';
import assert from 'node:assert/strict';
import { searchWebWithBackends, type SearchBackend } from '../../src/modules/agent/search-web.js';

test('searchWebWithBackends prefers DeepSeek over Tavily when both are enabled', async () => {
  const backends: SearchBackend[] = [
    {
      name: 'deepseek',
      enabled: () => true,
      search: async () => [{
        title: 'DeepSeek result',
        url: 'https://example.com/deepseek',
        snippet: 'from deepseek',
      }],
    },
    {
      name: 'tavily',
      enabled: () => true,
      search: async () => {
        throw new Error('tavily should not be called');
      },
    },
  ];
  const result = await searchWebWithBackends('deepseek v4', 5, backends);
  assert.equal(result.engine, 'deepseek');
  assert.equal(result.hits[0]?.url, 'https://example.com/deepseek');
});

test('searchWebWithBackends falls back to Tavily when DeepSeek errors', async () => {
  const backends: SearchBackend[] = [
    {
      name: 'deepseek',
      enabled: () => true,
      search: async () => {
        throw new Error('DeepSeek search failed (429): QPS limit');
      },
    },
    {
      name: 'tavily',
      enabled: () => true,
      search: async () => [{
        title: 'DeepSeek V4 release notes',
        url: 'https://example.com/tavily',
        snippet: 'DeepSeek V4 release notes from tavily',
      }],
    },
  ];
  const result = await searchWebWithBackends('DeepSeek V4 release', 5, backends);
  assert.equal(result.engine, 'tavily');
});

test('searchWebWithBackends uses Exa when Tavily throws quota error', async () => {
  const backends: SearchBackend[] = [
    {
      name: 'tavily',
      enabled: () => true,
      search: async () => {
        throw new Error('Tavily search failed (429): credit limit');
      },
    },
    {
      name: 'exa',
      enabled: () => true,
      search: async () => [{
        title: '小米澎程N90',
        url: 'https://www.xiaomiev.com/skynomad/n90',
        snippet: 'SkyNomad',
      }],
    },
  ];
  const result = await searchWebWithBackends('skynomad 澎程汽车', 5, backends);
  assert.equal(result.engine, 'exa');
  assert.equal(result.hits[0]?.url, 'https://www.xiaomiev.com/skynomad/n90');
});

test('searchWebWithBackends skips empty Tavily and uses DDG', async () => {
  const backends: SearchBackend[] = [
    { name: 'tavily', enabled: () => true, search: async () => [] },
    {
      name: 'ddg',
      enabled: () => true,
      search: async () => [{
        title: '小米澎程',
        url: 'https://baike.baidu.com/item/小米澎程',
        snippet: 'SkyNomad',
      }],
    },
  ];
  const result = await searchWebWithBackends('skynomad 澎程', 5, backends);
  assert.equal(result.engine, 'ddg');
  assert.equal(result.hits.length, 1);
});

test('searchWebWithBackends forwards oriQuestion to backends', async () => {
  let received: string | undefined;
  const backends: SearchBackend[] = [
    {
      name: 'deepseek',
      enabled: () => true,
      search: async (_query, _limit, options) => {
        received = options?.oriQuestion;
        return [{ title: '雷军 APEC', url: 'https://example.com/apec', snippet: '雷军 APEC 演讲' }];
      },
    },
  ];
  const result = await searchWebWithBackends('雷军 APEC 演讲', 5, backends, {
    oriQuestion: 'APEC 你的发言很好啊，你是如何准备发言稿的？',
  });
  assert.equal(result.engine, 'deepseek');
  assert.equal(received, 'APEC 你的发言很好啊，你是如何准备发言稿的？');
});
