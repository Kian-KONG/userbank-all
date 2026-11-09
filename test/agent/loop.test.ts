import test from 'node:test';
import assert from 'node:assert/strict';
import { gatherToolContext } from '../../src/modules/agent/loop.js';
import type { AgentTool, ToolDecision } from '../../src/modules/agent/types.js';
import type { LLMMessage } from '../../src/modules/chat/types.js';

const searchTool: AgentTool = {
  name: 'web_search',
  description: 'Search the web',
  async execute(args) {
    return {
      ok: true,
      summary: `searched ${String(args.query)}`,
      detail: 'result body',
      citations: [{ id: 'u1', title: 'Hit', snippet: 'snippet', url: 'https://example.com' }],
    };
  },
};

test('gatherToolContext runs a tool then stops on final', async () => {
  const events: string[] = [];
  const decisions: ToolDecision[] = [
    { action: 'tool', name: 'web_search', args: { query: 'e-bike' } },
    { action: 'final' },
  ];

  const result = await gatherToolContext({
    question: 'What do people think of this e-bike?',
    groupId: 'org-1',
    tools: [searchTool],
    onEvent: (event) => events.push(`${event.type}:${event.name}`),
    decide: async (_messages: LLMMessage[]) => decisions.shift() ?? { action: 'final' },
  });

  assert.equal(events.join(','), 'start:web_search,result:web_search');
  assert.match(result.notes, /searched e-bike/);
  assert.equal(result.citations[0]?.url, 'https://example.com');
});

test('gatherToolContext skips unknown tools and duplicate calls', async () => {
  let calls = 0;
  const countingTool: AgentTool = {
    name: 'web_search',
    description: 'Search the web',
    async execute() {
      calls += 1;
      return { ok: true, summary: 'ok', detail: 'd', citations: [] };
    },
  };

  const decisions: ToolDecision[] = [
    { action: 'tool', name: 'missing', args: {} },
    { action: 'tool', name: 'web_search', args: { query: 'q' } },
    { action: 'tool', name: 'web_search', args: { query: 'q' } },
    { action: 'final' },
  ];

  await gatherToolContext({
    question: 'q',
    groupId: 'org-1',
    tools: [countingTool],
    decide: async () => decisions.shift() ?? { action: 'final' },
  });

  assert.equal(calls, 1);
});

test('gatherToolContext skips web_search notes when Bing fails', async () => {
  const failTool: AgentTool = {
    name: 'web_search',
    description: 'Search the web',
    async execute() {
      return { ok: false, summary: 'Web search skipped', detail: 'bing down', citations: [] };
    },
  };
  const decisions: ToolDecision[] = [
    { action: 'tool', name: 'web_search', args: { query: 'bosch' } },
    { action: 'final' },
  ];

  const result = await gatherToolContext({
    question: 'latest bosch news',
    groupId: 'org-1',
    tools: [failTool],
    decide: async () => decisions.shift() ?? { action: 'final' },
  });

  assert.equal(result.notes, '');
  assert.equal(result.citations.length, 0);
});

test('gatherToolContext force-searches likely public-fact questions when knowledge missed', async () => {
  let query = '';
  const tool: AgentTool = {
    name: 'web_search',
    description: 'Search the web',
    async execute(args) {
      query = String(args.query);
      return {
        ok: true,
        summary: `searched ${query}`,
        detail: 'hit',
        citations: [{ id: 'u1', title: 'Hit', snippet: 's', url: 'https://example.com' }],
      };
    },
  };

  const result = await gatherToolContext({
    question: 'skynomad 澎程汽车',
    groupId: 'org-1',
    tools: [tool],
    knowledgeMissed: true,
    decide: async () => ({ action: 'final' }),
  });

  assert.equal(query, 'skynomad 澎程汽车');
  assert.match(result.notes, /searched skynomad/);
  assert.equal(result.citations[0]?.url, 'https://example.com');
});

test('gatherToolContext does not force-search greetings when knowledge missed', async () => {
  let calls = 0;
  const tool: AgentTool = {
    name: 'web_search',
    description: 'Search the web',
    async execute() {
      calls += 1;
      return { ok: true, summary: 'ok', detail: 'd', citations: [] };
    },
  };

  await gatherToolContext({
    question: '你好',
    groupId: 'org-1',
    tools: [tool],
    knowledgeMissed: true,
    decide: async () => ({ action: 'final' }),
  });

  assert.equal(calls, 0);
});

test('gatherToolContext does not force-search persona questions when knowledge missed', async () => {
  let calls = 0;
  const tool: AgentTool = {
    name: 'web_search',
    description: 'Search the web',
    async execute() {
      calls += 1;
      return { ok: true, summary: 'ok', detail: 'd', citations: [] };
    },
  };

  await gatherToolContext({
    question: '你是谁',
    groupId: 'org-1',
    tools: [tool],
    knowledgeMissed: true,
    decide: async () => ({ action: 'final' }),
  });

  assert.equal(calls, 0);
});

test('gatherToolContext does not force-search maybe questions when the model skips tools', async () => {
  let calls = 0;
  const tool: AgentTool = {
    name: 'web_search',
    description: 'Search the web',
    async execute() {
      calls += 1;
      return { ok: true, summary: 'ok', detail: 'd', citations: [] };
    },
  };

  await gatherToolContext({
    question: '澎程汽车怎么样',
    groupId: 'org-1',
    tools: [tool],
    knowledgeMissed: true,
    decide: async () => ({ action: 'final' }),
  });

  assert.equal(calls, 0);
});
