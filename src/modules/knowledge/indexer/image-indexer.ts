import { getPageImage, uploadChunkText, resolveImageOssKey, resolveChunkTextOssKey, listDescIndexedPages, getChunkText } from './oss-storage.js';
import { embed } from '../../indexing/embedding.client.js';
import { env } from '../../../config/env.js';
import { requestResilient } from '../../../plugins/upstream-request.js';
import { listIndexedChunkPages, upsertChunk } from '../document-chunks.js';
import {
  DEFAULT_VISION_PAGES_PER_REQUEST,
  resolveVisionPagesPerRequest,
  visionRequestTimeoutMs,
} from './vision-config.js';

/** Default pages per Qwen vision API request (tests and chunkPageNumbers default). */
export const VISION_PAGES_PER_REQUEST = DEFAULT_VISION_PAGES_PER_REQUEST;

/** Thrown when indexing is cancelled mid-run (worker should not mark as failed). */
export const INDEXING_CANCELLED_ERROR = 'Indexing cancelled';

const IMAGE_DESC_SUFFIX = 'desc.txt';

export interface ImageIndexProgress {
  pageCount: number;
  indexedChunkPages: number;
}

const PAGE_VISUAL_SCHEMA = `\`\`\`json
{
  "visuals": [
    {
      "type": "...",
      "title": "...",
      "axes": {"x": "...", "y": "...", "unit": "..."},
      "legend": ["..."],
      "data": [
        {"series": "...", "category": "...", "value": "exact numeric with unit"}
      ]
    }
  ],
  "summary": "A concise paragraph that highlights key trends and mentions ALL specific numbers from the visuals."
}
\`\`\``;

const BATCH_VISION_PROMPT = `You are an expert at extracting structured data from images of PDF pages containing charts, tables, and figures.

**Task:**
For EACH labeled page image below, extract every visible data point from all charts, tables, and figures on that page.
Ignore non-data text (e.g., headers, footers, narrative paragraphs) unless it directly labels the visuals.

**Instructions (repeat for every page):**
1. For each visual element, provide:
   - **Type** (bar chart, line chart, pie chart, table, scatter plot, etc.)
   - **Title** (if present)
   - **Axis labels & units** (for charts) or **column headers** (for tables)
   - **Legend categories** (if any)

2. Return ONE JSON object with a "pages" array. Each item must include "pageNumber" matching the label before the image, plus the per-page schema:

\`\`\`json
{
  "pages": [
    {
      "pageNumber": 1,
      "visuals": [ ... ],
      "summary": "..."
    }
  ]
}
\`\`\`

Per-page content must follow this schema:
${PAGE_VISUAL_SCHEMA}`;

export function chunkPageNumbers(
  pageCount: number,
  batchSize = VISION_PAGES_PER_REQUEST,
): number[][] {
  const batches: number[][] = [];
  for (let start = 1; start <= pageCount; start += batchSize) {
    const batch: number[] = [];
    for (let pageNumber = start; pageNumber < start + batchSize && pageNumber <= pageCount; pageNumber++) {
      batch.push(pageNumber);
    }
    batches.push(batch);
  }
  return batches;
}

export function pendingPagesInBatch(
  pageNumbers: number[],
  completedPages: ReadonlySet<number>,
): number[] {
  return pageNumbers.filter(pageNumber => !completedPages.has(pageNumber));
}

export function extractJsonFromModelText(raw: string): unknown {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (match) {
      return JSON.parse(match[1].trim());
    }
    throw new Error('Failed to parse vision model JSON response');
  }
}

export function parseBatchVisionResponse(raw: string, expectedPageNumbers: number[]): string[] {
  const parsed = extractJsonFromModelText(raw) as {
    pages?: Array<Record<string, unknown> & { pageNumber?: unknown }>;
  };

  if (!parsed?.pages || !Array.isArray(parsed.pages)) {
    throw new Error('Vision response missing pages array');
  }

  const byPage = new Map<number, string>();
  for (const entry of parsed.pages) {
    const pageNumber = entry.pageNumber;
    if (typeof pageNumber !== 'number') continue;
    byPage.set(pageNumber, JSON.stringify(entry));
  }

  return expectedPageNumbers.map((pageNumber) => {
    const text = byPage.get(pageNumber);
    if (!text) {
      throw new Error(`Vision response missing description for page ${pageNumber}`);
    }
    return text;
  });
}

export function isValidCheckpointedDescription(content: string): boolean {
  const trimmed = content.trim();
  if (trimmed.length >= 20) {
    return true;
  }

  try {
    const parsed = extractJsonFromModelText(trimmed) as Record<string, unknown>;
    return (
      typeof parsed === 'object'
      && parsed !== null
      && ('pages' in parsed || 'summary' in parsed || 'visuals' in parsed)
    );
  } catch {
    return false;
  }
}

async function assertShouldContinue(shouldContinue?: () => Promise<boolean>): Promise<void> {
  if (!shouldContinue || await shouldContinue()) {
    return;
  }
  throw new Error(INDEXING_CANCELLED_ERROR);
}

async function describeImageBatch(
  pages: Array<{ pageNumber: number; imageBase64: string }>,
): Promise<string[]> {
  const content: Array<
    | { type: 'text'; text: string }
    | { type: 'image_url'; image_url: { url: string } }
  > = [{ type: 'text', text: BATCH_VISION_PROMPT }];

  for (const page of pages) {
    content.push({ type: 'text', text: `--- Page ${page.pageNumber} ---` });
    content.push({
      type: 'image_url',
      image_url: { url: `data:image/png;base64,${page.imageBase64}` },
    });
  }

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
      messages: [{ role: 'user', content }],
      max_tokens: Math.min(20_000, 4096 * pages.length),
    }),
    retriesPerUrl: 1,
    timeout: visionRequestTimeoutMs(pages.length),
  });

  const raw = data.choices[0]?.message?.content ?? '';
  return parseBatchVisionResponse(raw, pages.map(p => p.pageNumber));
}

export async function describeImageBatchWithDowngrade(
  pages: Array<{ pageNumber: number; imageBase64: string }>,
  describeBatch: (
    batch: Array<{ pageNumber: number; imageBase64: string }>,
  ) => Promise<string[]> = describeImageBatch,
): Promise<string[]> {
  try {
    return await describeBatch(pages);
  } catch (batchError) {
    if (pages.length <= 1) {
      throw batchError;
    }

    const descriptions: string[] = [];
    for (const page of pages) {
      try {
        const [description] = await describeBatch([page]);
        descriptions.push(description);
      } catch (pageError) {
        const message = pageError instanceof Error ? pageError.message : String(pageError);
        throw new Error(`Vision failed for page ${page.pageNumber}: ${message}`);
      }
    }
    return descriptions;
  }
}

async function loadCheckpointedDescriptions(
  groupId: string,
  documentId: string,
  pageCount: number,
  embeddedPages: ReadonlySet<number>,
): Promise<{ texts: string[]; visionCompleted: Set<number> }> {
  const texts: string[] = new Array(pageCount);
  const visionCompleted = new Set<number>();
  const indexedPages = await listDescIndexedPages(groupId, documentId);

  for (const pageNumber of indexedPages) {
    if (pageNumber < 1 || pageNumber > pageCount) continue;

    const content = await getChunkText(
      groupId,
      documentId,
      pageNumber,
      IMAGE_DESC_SUFFIX,
    );

    if (!isValidCheckpointedDescription(content) && !embeddedPages.has(pageNumber)) {
      continue;
    }

    texts[pageNumber - 1] = content;
    visionCompleted.add(pageNumber);
  }

  return { texts, visionCompleted };
}

async function persistIndexedPage(
  documentId: string,
  groupId: string,
  pageNumber: number,
  text: string,
  precomputedVector?: number[],
): Promise<void> {
  let vector = precomputedVector;
  if (!vector) {
    const vectors = await embed([text]);
    if (!vectors?.[0]) {
      throw new Error(`Embedding failed for page ${pageNumber}`);
    }
    vector = vectors[0];
  }

  const textOssKey = resolveChunkTextOssKey(
    groupId,
    documentId,
    pageNumber,
    IMAGE_DESC_SUFFIX,
  );

  await upsertChunk(documentId, groupId, {
    pageNumber,
    sourcePageNumber: pageNumber,
    content: text,
    embedding: vector,
    textOssKey,
    imageOssKey: resolveImageOssKey(groupId, documentId, pageNumber),
  });
}

export async function indexImage(
  documentId: string,
  groupId: string,
  pageCount: number,
  shouldContinue?: () => Promise<boolean>,
): Promise<ImageIndexProgress> {
  const embeddedPages = new Set(await listIndexedChunkPages(documentId));
  const { texts, visionCompleted } = await loadCheckpointedDescriptions(
    groupId,
    documentId,
    pageCount,
    embeddedPages,
  );
  const pagesPerRequest = resolveVisionPagesPerRequest(groupId);

  for (const pageNumbers of chunkPageNumbers(pageCount, pagesPerRequest)) {
    const pendingVision = pendingPagesInBatch(pageNumbers, visionCompleted);
    if (pendingVision.length > 0) {
      const batchPages = await Promise.all(
        pendingVision.map(async (pageNumber) => ({
          pageNumber,
          imageBase64: (await getPageImage(groupId, documentId, pageNumber)).toString('base64'),
        })),
      );
      const descriptions = await describeImageBatchWithDowngrade(batchPages);
      for (let i = 0; i < pendingVision.length; i++) {
        const pageNumber = pendingVision[i];
        texts[pageNumber - 1] = descriptions[i];
        await uploadChunkText(groupId, documentId, pageNumber, descriptions[i], IMAGE_DESC_SUFFIX);
        visionCompleted.add(pageNumber);
      }
    }

    await assertShouldContinue(shouldContinue);

    const pendingEmbed = pageNumbers.filter(pageNumber => !embeddedPages.has(pageNumber));
    if (pendingEmbed.length === 0) {
      continue;
    }

    const embedInputs = pendingEmbed.map((pageNumber) => {
      const text = texts[pageNumber - 1];
      if (!text) {
        throw new Error(`Missing vision description for page ${pageNumber}`);
      }
      return { pageNumber, text };
    });

    const vectors = await embed(embedInputs.map(input => input.text));
    if (!vectors || vectors.length !== embedInputs.length) {
      throw new Error(`Embedding failed for pages ${pendingEmbed.join(', ')}`);
    }

    for (let i = 0; i < embedInputs.length; i++) {
      const { pageNumber, text } = embedInputs[i];
      const vector = vectors[i];
      if (!vector) {
        throw new Error(`Embedding failed for page ${pageNumber}`);
      }

      await persistIndexedPage(documentId, groupId, pageNumber, text, vector);
      embeddedPages.add(pageNumber);
      await assertShouldContinue(shouldContinue);
    }
  }

  if (embeddedPages.size !== pageCount) {
    throw new Error(`Indexed ${embeddedPages.size}/${pageCount} pages`);
  }

  return { pageCount, indexedChunkPages: embeddedPages.size };
}
