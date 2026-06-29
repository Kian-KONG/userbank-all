import { countSearchIndexRows, isHybridSearchReady } from './retriever/pg-search.js';

export interface KnowledgeIndexHealth {
  hybridSearchReady: boolean;
  chunks: number;
  searchTextRows: number;
  vectorRows: number;
  searchTextCoverage: number;
  vectorCoverage: number;
}

export async function getKnowledgeIndexHealth(groupId?: string): Promise<KnowledgeIndexHealth> {
  const [hybridSearchReady, counts] = await Promise.all([
    isHybridSearchReady(),
    countSearchIndexRows(groupId),
  ]);

  const searchTextCoverage = counts.chunks > 0 ? counts.searchText / counts.chunks : 1;
  const vectorCoverage = counts.chunks > 0 ? counts.vectors / counts.chunks : 1;

  return {
    hybridSearchReady,
    chunks: counts.chunks,
    searchTextRows: counts.searchText,
    vectorRows: counts.vectors,
    searchTextCoverage,
    vectorCoverage,
  };
}
