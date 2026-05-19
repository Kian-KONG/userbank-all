import { env } from '../../config/env.js';
import { Client } from 'minio';
import { writeFileSync, mkdirSync, readFileSync, existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const LOCAL_STORAGE = join(process.cwd(), 'data', 'markdown');

let minioClient: Client | null = null;

function isMinioEnabled(): boolean {
  return !!env.MINIO_ENDPOINT;
}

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

function localPath(docId: string): string {
  return join(LOCAL_STORAGE, `${docId}.md`);
}

async function ensureBucket(): Promise<void> {
  const client = getClient();
  const exists = await client.bucketExists(env.MINIO_BUCKET);
  if (!exists) {
    await client.makeBucket(env.MINIO_BUCKET);
  }
}

export async function uploadMarkdown(docId: string, markdown: string): Promise<string> {
  if (!isMinioEnabled()) {
    mkdirSync(LOCAL_STORAGE, { recursive: true });
    writeFileSync(localPath(docId), markdown, 'utf-8');
    return `local://${docId}`;
  }
  await ensureBucket();
  const client = getClient();
  const key = objectKey(docId);
  await client.putObject(env.MINIO_BUCKET, key, markdown);
  return `${env.MINIO_BUCKET}/${key}`;
}

export async function getMarkdown(docId: string): Promise<string> {
  if (!isMinioEnabled()) {
    const path = localPath(docId);
    if (!existsSync(path)) throw new Error(`Markdown not found: ${docId}`);
    return readFileSync(path, 'utf-8');
  }
  const client = getClient();
  const stream = await client.getObject(env.MINIO_BUCKET, objectKey(docId));
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf-8');
}

export async function deleteMarkdown(docId: string): Promise<void> {
  if (!isMinioEnabled()) {
    const path = localPath(docId);
    if (existsSync(path)) unlinkSync(path);
    return;
  }
  const client = getClient();
  await client.removeObject(env.MINIO_BUCKET, objectKey(docId));
}
