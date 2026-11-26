import type { RagConfig } from '../core/config.js';
import type { AppDependencies } from '../core/types.js';
import { EmbeddingService } from '../services/embedding.js';
import { QdrantService } from '../services/qdrant.js';
import { RerankerService } from '../services/reranker.js';
import { TablesWorkerService } from '../services/tables-worker.js';
import { VisionService } from '../services/vision.js';

export function createDependencies(config: RagConfig): AppDependencies {
  return {
    embedding: new EmbeddingService(config),
    reranker: new RerankerService(config),
    vision: new VisionService(config),
    qdrant: new QdrantService(config),
    tables: new TablesWorkerService(config),
  };
}
