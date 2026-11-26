export const EOS_TOKEN = '<|endoftext|>';
export const DEFAULT_QUERY_INSTRUCTION = 'Given a web search query, retrieve relevant passages that answer the query';
export const EMBED_SAFE_TOKEN_LIMIT = 7680;

export function estimateTokens(text: string): number {
  let tokens = 0;
  for (const char of text) {
    const cp = char.codePointAt(0) ?? 0;
    if (cp >= 0x4e00 && cp <= 0x9fff) tokens += 1;
    else if (!/\s/u.test(char)) tokens += 0.25;
  }
  return Math.max(1, Math.round(tokens));
}

export function clipToTokenBudget(text: string, maxTokens = EMBED_SAFE_TOKEN_LIMIT): string {
  const stripped = text.trim();
  if (!stripped) return '';
  if (estimateTokens(stripped) <= maxTokens) return stripped;
  let lo = 1;
  let hi = stripped.length;
  let best = '';
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const candidate = stripped.slice(0, mid).trimEnd();
    if (!candidate) break;
    if (estimateTokens(candidate) <= maxTokens) {
      best = candidate;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best || stripped.slice(0, 1);
}

export function prepareText(text: string, inputType: 'query' | 'document', instruction: string): string {
  const body = inputType === 'query' ? `Instruct: ${instruction}\nQuery: ${text}` : text;
  return body.endsWith(EOS_TOKEN) ? body : `${body}${EOS_TOKEN}`;
}

export function l2Normalize(vector: number[]): number[] {
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return norm === 0 ? vector : vector.map((value) => value / norm);
}

export function truncateDimension(vector: number[], dimension: number): number[] {
  if (vector.length < dimension) {
    throw new Error(`Embedding dimension ${vector.length} is smaller than expected ${dimension}`);
  }
  return vector.slice(0, dimension);
}
