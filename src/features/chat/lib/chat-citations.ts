import type { Citation } from '@/types/chat';

export function isWebCitation(citation: Citation): boolean {
  return Boolean(citation.url?.trim());
}

export function splitChatCitations(citations: readonly Citation[]): {
  knowledge: Citation[];
  web: Citation[];
} {
  const knowledge: Citation[] = [];
  const web: Citation[] = [];
  for (const citation of citations) {
    if (isWebCitation(citation)) web.push(citation);
    else knowledge.push(citation);
  }
  return { knowledge, web };
}
