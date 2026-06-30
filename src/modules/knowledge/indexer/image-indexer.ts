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
import {
  formatVisionDescription,
  isValidCheckpointedDescription,
  stripVisionDescMarker,
} from './vision-desc-format.js';

export {
  VISION_DESC_FORMAT_VERSION,
  formatVisionDescription,
  isValidCheckpointedDescription,
  stripVisionDescMarker,
} from './vision-desc-format.js';

/** Default pages per Qwen vision API request (tests and chunkPageNumbers default). */
export const VISION_PAGES_PER_REQUEST = DEFAULT_VISION_PAGES_PER_REQUEST;

/** Thrown when indexing is cancelled mid-run (worker should not mark as failed). */
export const INDEXING_CANCELLED_ERROR = 'Indexing cancelled';

const IMAGE_DESC_SUFFIX = 'desc.txt';

export interface ImageIndexProgress {
  pageCount: number;
  indexedChunkPages: number;
}

const VISION_PROMPT = `You are a data extraction expert analyzing a page from a PDF document.
        Your task is to extract ALL text and data from the charts/tables/images on this page with maximum precision.
 
        CRITICAL INSTRUCTIONS:
        1. Identify ALL charts, tables, or figures on the page.
        2. Extract EVERY single data point with its EXACT value - do NOT skip any.
        3. Use EXACT numerical values as shown (e.g., "5.2 million", "37.5%").
        4. Preserve original units, axes labels, and legends.
        5. If there is regular text on the page, summarize it briefly.
 
        STEP 1 - Chart/Table Identification:
        For each visual element found:
        - Type: (bar chart, line chart, table, etc.)
        - Title/Caption:
        - Axes and Legends:
 
        STEP 2 - Complete Data Extraction:
        List ALL data points in this format:
        [Chart Title] Series/Category: Exact Value (Unit)
 
        STEP 3 - Comprehensive Description:
        Provide a detailed summary that mentions ALL specific numbers, trends, and key findings from the visuals.
 
        IMPORTANT: You MUST extract and list EVERY single data point visible. Do not summarize or approximate.`;

function buildVisionPrompt(pageCount: number): string {
  if (pageCount <= 1) {
    return VISION_PROMPT;
  }

  return `${VISION_PROMPT}

The message includes ${pageCount} page images. Apply the instructions above independently to EACH page image.
Start each page's output with a line exactly in the form: --- Page <pageNumber> ---
Use the page number from the label before that image.`;
}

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
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Vision response empty');
  }

  if (expectedPageNumbers.length === 1) {
    return [trimmed];
  }

  const bySection = new Map<number, string>();
  const sectionPattern = /--- Page (\d+) ---\s*([\s\S]*?)(?=--- Page \d+ ---|$)/g;
  for (const match of trimmed.matchAll(sectionPattern)) {
    bySection.set(Number(match[1]), match[2].trim());
  }

  if (bySection.size > 0) {
    return expectedPageNumbers.map((pageNumber) => {
      const text = bySection.get(pageNumber);
      if (!text) {
        throw new Error(`Vision response missing description for page ${pageNumber}`);
      }
      return text;
    });
  }

  const parsed = extractJsonFromModelText(trimmed) as {
    pages?: Array<Record<string, unknown> & { pageNumber?: unknown }>;
  };

  if (!parsed?.pages || !Array.isArray(parsed.pages)) {
    throw new Error('Vision response missing page sections');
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
  > = [{ type: 'text', text: buildVisionPrompt(pages.length) }];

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
  const bodyText = stripVisionDescMarker(text);
  let vector = precomputedVector;
  if (!vector) {
    const vectors = await embed([bodyText]);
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
    content: bodyText,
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
        const formatted = formatVisionDescription(descriptions[i]);
        texts[pageNumber - 1] = formatted;
        await uploadChunkText(groupId, documentId, pageNumber, formatted, IMAGE_DESC_SUFFIX);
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

    const vectors = await embed(embedInputs.map(input => stripVisionDescMarker(input.text)));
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
