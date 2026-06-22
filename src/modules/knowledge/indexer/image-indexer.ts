import { getPageImage, uploadChunkText, resolveImageOssKey } from './oss-storage.js';
import { embed } from '../../indexing/embedding.client.js';
import { env } from '../../../config/env.js';
import { requestResilient } from '../../../plugins/upstream-request.js';
import type { IndexedChunk } from './text-indexer.js';

const VISION_PROMPT = '请详细描述这张文档页面上的所有内容，包含文字、图表、布局结构。用中文描述。';

async function describeImage(imageBase64: string): Promise<string> {
  const { data } = await requestResilient<{
    choices: Array<{ message: { content: string } }>;
  }>({
    urls: [env.LLM_API_URL],
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.LLM_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.QWEN_VISION_MODEL,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: VISION_PROMPT },
            { type: 'image_url', image_url: { url: `data:image/png;base64,${imageBase64}` } },
          ],
        },
      ],
      max_tokens: 2048,
    }),
    retriesPerUrl: 1,
    timeout: 60_000,
  });
  return data.choices[0]?.message?.content ?? '';
}

export async function indexImage(
  documentId: string,
  groupId: string,
  pageCount: number,
): Promise<IndexedChunk[]> {
  const texts: string[] = [];

  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    const imageBuf = await getPageImage(groupId, documentId, pageNumber);
    const base64 = imageBuf.toString('base64');
    const desc = await describeImage(base64);
    texts.push(desc);
  }

  const vectors = await embed(texts);
  if (!vectors) {
    throw new Error('Embedding failed during image indexing');
  }

  const chunks: IndexedChunk[] = [];
  for (let i = 0; i < texts.length; i++) {
    const pageNumber = i + 1;
    chunks.push({
      pageNumber,
      content: texts[i].slice(0, 200),
      embedding: vectors[i],
      textOssKey: await uploadChunkText(groupId, documentId, pageNumber, texts[i], 'desc.txt'),
      imageOssKey: resolveImageOssKey(groupId, documentId, pageNumber),
    });
  }

  return chunks;
}
