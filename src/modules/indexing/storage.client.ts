import { env } from '../../config/env.js';
import { Client } from 'minio';

let minioClient: Client | null = null;

function getClient(): Client {
  if (!minioClient) {
    minioClient = new Client({
      endPoint: env.MINIO_ENDPOINT!,
      port: env.MINIO_PORT,
      useSSL: env.MINIO_USE_SSL,
      accessKey: env.MINIO_ACCESS_KEY,
      secretKey: env.MINIO_SECRET_KEY,
    });
  }
  return minioClient;
}

function objectKey(docId: string): string {
  return `${docId}/raw.md`;
}

async function ensureBucket(): Promise<void> {
  const client = getClient();
  const exists = await client.bucketExists(env.MINIO_BUCKET);
  if (!exists) {
    await client.makeBucket(env.MINIO_BUCKET);
  }
}

export async function uploadMarkdown(docId: string, markdown: string): Promise<string> {
  await ensureBucket();
  const client = getClient();
  const key = objectKey(docId);
  await client.putObject(env.MINIO_BUCKET, key, markdown);
  return `${env.MINIO_BUCKET}/${key}`;
}

export async function getMarkdown(docId: string): Promise<string> {
  const client = getClient();
  const stream = await client.getObject(env.MINIO_BUCKET, objectKey(docId));
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf-8');
}

export async function deleteMarkdown(docId: string): Promise<void> {
  const client = getClient();
  await client.removeObject(env.MINIO_BUCKET, objectKey(docId));
}
