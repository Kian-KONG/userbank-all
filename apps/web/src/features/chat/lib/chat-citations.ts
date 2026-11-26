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

export function sourceGroupKey(citation: Citation): string {
  return citation.url ? `${citation.title}::${citation.url}` : citation.title;
}

export interface CitationGroup {
  key: string;
  title: string;
  url?: string;
  items: Citation[];
}

export function groupCitations(citations: readonly Citation[]): CitationGroup[] {
  const groups: CitationGroup[] = [];
  for (const citation of citations) {
    const key = sourceGroupKey(citation);
    const existing = groups.find((group) => group.key === key);
    if (existing) {
      existing.items.push(citation);
    } else {
      groups.push({
        key,
        title: citation.title,
        url: citation.url,
        items: [citation],
      });
    }
  }
  return groups;
}

/** Hostname for web sources; null when missing or unparseable. */
export function citationHost(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}
