import { QdrantClient } from '@qdrant/js-client-rest';
import { env } from '../config/env.js';

let client: QdrantClient | null = null;

export function getQdrantClient(): QdrantClient {
  if (!client) {
    client = new QdrantClient({
      url: env.QDRANT_URL,
      apiKey: env.QDRANT_API_KEY || undefined,
    });
  }
  return client;
}

export async function checkQdrantConnectivity(): Promise<void> {
  await getQdrantClient().getCollections();
}

export async function ensureKnowledgeCollection(): Promise<void> {
  const collectionName = env.QDRANT_COLLECTION;
  const qdrant = getQdrantClient();
  const { collections } = await qdrant.getCollections();
  const exists = collections.some((collection) => collection.name === collectionName);

  if (exists) {
    return;
  }

  await qdrant.createCollection(collectionName, {
    vectors: {
      size: env.VECTOR_STORE_DIMENSION,
      distance: 'Cosine',
    },
  });

  await qdrant.createPayloadIndex(collectionName, {
    field_name: 'group_id',
    field_schema: 'keyword',
  });
  await qdrant.createPayloadIndex(collectionName, {
    field_name: 'document_id',
    field_schema: 'keyword',
  });
}
