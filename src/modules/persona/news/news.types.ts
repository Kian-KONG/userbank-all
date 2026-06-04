export type NewsProvider = 'exa' | 'tavily';

export interface PersonaNewsItem {
  id: string;
  personaId: string;
  title: string;
  url: string;
  snippet: string;
  source: string;
  provider: string;
  publishedAt: string | null;
  createdAt: string;
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  publishedAt: string | null;
  provider: NewsProvider;
  raw: unknown;
}

export interface ProviderSearchOutcome {
  results: SearchResult[];
  status: 'success' | 'limited' | 'failed';
}

export interface PersonaNewsRefreshResult {
  news: PersonaNewsItem[];
  refreshed: boolean;
  failed: boolean;
  status: string;
}
