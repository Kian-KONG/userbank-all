import { BadRequestError } from '../core/errors.js';
import type { RagConfig } from '../core/config.js';
import type { VisionClient, VisionPage } from '../core/types.js';
import { isRecord, parseJson, postJson } from '../clients/http.js';

export const VISION_PROMPT = `You are a meticulous chart, table, and figure data extraction expert analyzing a page from a PDF or PowerPoint document.

Your task is to extract ALL meaningful information from charts, tables, legends, figures, and surrounding text on this page with maximum precision.

You must handle two types of values:
1. Exact values explicitly printed on the page.
2. Estimated values inferred from chart geometry when exact labels are not printed.

Do NOT ignore data points simply because exact labels are missing.

After the human-readable extraction, also provide a machine-readable JSON object when possible.

IMPORTANT RULES:
- Never fabricate precision.
- Never convert an estimated value into an exact value.
- Never skip data points because values are not labeled.
- If visual estimation is required, provide the best reasonable numeric estimate based on the chart scale.
`;

export function buildVisionPrompt(pageCount: number): string {
  if (pageCount <= 1) return VISION_PROMPT;
  return `${VISION_PROMPT}\n\nThe message includes ${pageCount} page images. Apply the instructions above independently to EACH page image.\nStart each page's output with a line exactly in the form: --- Page <pageNumber> ---\nUse the page number from the label before that image.`;
}

function extractJsonFromModelText(raw: string): unknown {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (!match?.[1]) throw new Error('Failed to parse vision model JSON response');
    try {
      return JSON.parse(match[1].trim());
    } catch {
      throw new Error('Failed to parse vision model JSON response');
    }
  }
}

function requirePageText(mapping: Map<number, string>, pageNumber: number): string {
  const text = mapping.get(pageNumber);
  if (!text) throw new Error(`Vision response missing description for page ${pageNumber}`);
  return text;
}

export function parseBatchVisionResponse(raw: string, expectedPageNumbers: number[]): string[] {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('Vision response empty');
  if (expectedPageNumbers.length === 1) return [trimmed];

  const bySection = new Map<number, string>();
  const pattern = /--- Page (\d+) ---\s*([\s\S]*?)(?=--- Page \d+ ---|$)/g;
  for (const match of trimmed.matchAll(pattern)) {
    bySection.set(Number(match[1]), (match[2] ?? '').trim());
  }
  if (bySection.size) return expectedPageNumbers.map((number) => requirePageText(bySection, number));

  const parsed = extractJsonFromModelText(trimmed);
  if (!isRecord(parsed) || !Array.isArray(parsed.pages)) {
    throw new Error('Vision response missing page sections');
  }
  const byPage = new Map<number, string>();
  for (const entry of parsed.pages) {
    if (isRecord(entry) && Number.isInteger(entry.pageNumber)) {
      byPage.set(entry.pageNumber as number, JSON.stringify(entry));
    }
  }
  return expectedPageNumbers.map((number) => requirePageText(byPage, number));
}

export class VisionService implements VisionClient {
  constructor(private readonly config: RagConfig) {}

  async describePages(pages: VisionPage[]): Promise<string[]> {
    if (!pages.length) return [];
    const content: Array<Record<string, unknown>> = [{ type: 'text', text: buildVisionPrompt(pages.length) }];
    for (const page of pages) {
      content.push({ type: 'text', text: `--- Page ${page.page_number} ---` });
      content.push({
        type: 'image_url',
        image_url: { url: `data:${page.image_mime || 'image/png'};base64,${page.image_base64}` },
      });
    }
    const response = await postJson(
      this.config.llmApiUrl,
      { Authorization: `Bearer ${this.config.llmApiKey}` },
      {
        model: this.config.visionModel,
        messages: [{ role: 'user', content }],
        max_tokens: Math.min(20_000, Math.max(8192, 8192 * pages.length)),
      },
      this.config.visionRequestTimeoutMs,
    );
    if (!response.ok) throw new Error('vision describe failed');
    const parsed = parseJson(response.text);
    const choices = isRecord(parsed) && Array.isArray(parsed.choices) ? parsed.choices : [];
    const first = choices[0];
    const message = isRecord(first) && isRecord(first.message) ? first.message : null;
    if (!message || typeof message.content !== 'string') throw new Error('Vision response missing message content');
    return parseBatchVisionResponse(message.content, pages.map((page) => page.page_number));
  }

  async describePagesWithDowngrade(pages: VisionPage[]): Promise<string[]> {
    const ordered = [...pages].sort((left, right) => left.page_number - right.page_number);
    try {
      return await this.describePages(ordered);
    } catch (batchError) {
      if (ordered.length <= 1) throw batchError;
      const descriptions: string[] = [];
      for (const page of ordered) {
        try {
          descriptions.push(...(await this.describePages([page])));
        } catch {
          throw new Error('vision describe failed');
        }
      }
      return descriptions;
    }
  }
}

export function ensureVisionPages(pages: VisionPage[]): void {
  if (!pages.length) throw new BadRequestError('Empty pages');
}
