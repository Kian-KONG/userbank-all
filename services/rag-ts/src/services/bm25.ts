import { createHash } from 'node:crypto';

const INDEX_MOD = 2_147_483_647;
const TOKEN_PATTERN = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff\u3040-\u309f\u30a0-\u30ff]|[A-Za-z0-9]+/gu;

export interface SparseVector {
  indices: number[];
  values: number[];
}

export function tokenize(text: string): string[] {
  return text ? [...text.matchAll(TOKEN_PATTERN)].map((match) => match[0]) : [];
}

export function tokenToIndex(token: string): number {
  const digest = createHash('md5').update(token, 'utf8').digest();
  return digest.readUInt32BE(0) % INDEX_MOD;
}

export function textToSparseVector(text: string): SparseVector {
  const counts = new Map<string, number>();
  for (const token of tokenize(text)) counts.set(token, (counts.get(token) ?? 0) + 1);
  const indexTf = new Map<number, number>();
  for (const [token, tf] of counts) {
    const index = tokenToIndex(token);
    indexTf.set(index, (indexTf.get(index) ?? 0) + tf);
  }
  const paired = [...indexTf.entries()].sort(([a], [b]) => a - b);
  return { indices: paired.map(([index]) => index), values: paired.map(([, value]) => value) };
}
