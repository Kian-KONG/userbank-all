import { env } from '../../config/env.js';
import { writeFile, readFile, mkdir, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';

const LOCAL_BASE = join(process.cwd(), 'data', 'markdown');

let minioClient: import('minio').Client | null = null;

async function getMinioClient(): Promise<import('minio').Client> {
  if (!minioClient) {
    const { Client } = await import('minio');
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

function useMinio(): boolean {
  return !!env.MINIO_ENDPOINT;
}

function objectName(docId: string): string {
  return `${docId}/raw.md`;
}

export async function uploadMarkdown(docId: string, markdown: string): Promise<string> {
  if (useMinio()) {
    const client = await getMinioClient();
    const bucket = env.MINIO_BUCKET;
    const exists = await client.bucketExists(bucket);
    if (!exists) {
      await client.makeBucket(bucket);
    }
    const objName = objectName(docId);
    await client.putObject(bucket, objName, markdown);
    return `${bucket}/${objName}`;
  }

  const dir = join(LOCAL_BASE, docId);
  await mkdir(dir, { recursive: true });
  const filePath = join(dir, 'raw.md');
  await writeFile(filePath, markdown, 'utf-8');
  return filePath;
}

export async function getMarkdown(docId: string): Promise<string> {
  if (useMinio()) {
    const client = await getMinioClient();
    const stream = await client.getObject(env.MINIO_BUCKET, objectName(docId));
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks).toString('utf-8');
  }

  const filePath = join(LOCAL_BASE, docId, 'raw.md');
  return await readFile(filePath, 'utf-8');
}

export async function deleteMarkdown(docId: string): Promise<void> {
  if (useMinio()) {
    const client = await getMinioClient();
    await client.removeObject(env.MINIO_BUCKET, objectName(docId));
    return;
  }

  const filePath = join(LOCAL_BASE, docId, 'raw.md');
  await unlink(filePath);
}
