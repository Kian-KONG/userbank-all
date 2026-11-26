export interface SearchHit {
  title: string;
  url: string;
  snippet: string;
}

const LATIN_STOP = new Set([
  'the', 'a', 'an', 'of', 'for', 'and', 'or', 'to', 'in', 'on', 'is', 'it', 'at', 'by', 'from', 'with', 'vs',
]);

const CJK_STOP = new Set([
  '汽车', '公司', '新闻', '中国', '有限', '什么', '怎么', '如何', '请问', '一下',
  '最新', '关于', '可以', '这个', '那个', '还是', '不是', '以及', '信息', '产品', '介绍', '官网',
]);

export function queryTokens(query: string): string[] {
  const tokens = new Set<string>();
  for (const match of query.match(/[A-Za-z][A-Za-z0-9._-]{1,}/g) ?? []) {
    const token = match.toLowerCase();
    if (!LATIN_STOP.has(token)) tokens.add(token);
  }
  for (const run of query.match(/[\u3400-\u9fff]{2,}/g) ?? []) {
    tokens.add(run);
    for (let i = 0; i <= run.length - 2; i += 1) {
      const gram = run.slice(i, i + 2);
      if (!CJK_STOP.has(gram)) tokens.add(gram);
    }
  }
  return [...tokens];
}

export function isRelevantHit(query: string, hit: SearchHit): boolean {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return true;
  const hay = `${hit.title}\n${hit.snippet}\n${hit.url}`.toLowerCase();
  return tokens.some((token) => hay.includes(token.toLowerCase()));
}

export function filterRelevantHits<T extends SearchHit>(query: string, hits: T[]): T[] {
  return hits.filter((hit) => isRelevantHit(query, hit));
}
