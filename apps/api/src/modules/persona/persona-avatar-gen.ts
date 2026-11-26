import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const IMAGE_GEN_TIMEOUT_MS = 90_000;
const MIN_IMAGE_BYTES = 32;

export interface ImageGenConfig {
  chatCompletionsUrl: string;
  imageApiUrl?: string;
  apiKey: string;
  model: string;
  timeoutMs?: number;
}

const STYLE_LOCK = [
  'Digital editorial illustration portrait matching professional UX research persona avatars.',
  'Head-and-shoulders bust, subject facing the camera with a slight natural smile.',
  'Semi-realistic painterly illustration: smooth shading, clean edges, stylized-realistic (not photorealistic, not 3D render, not anime, not photobooth).',
  'Soft even studio lighting, contemporary everyday or professional clothing that fits the role.',
  'Plain pure white background, square 1:1 composition, subject centered.',
  'No text, no watermark, no logo, no props, no scenery.',
].join(' ');

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function pickProfileField(profile: Record<string, unknown>, ...keys: string[]): string {
  const lookup = new Map<string, unknown>();
  for (const [k, v] of Object.entries(profile)) {
    lookup.set(normalizeKey(k), v);
  }
  for (const key of keys) {
    const value = lookup.get(normalizeKey(key));
    if (value == null || value === '') continue;
    if (typeof value === 'object') continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return '';
}

export function buildPersonaAvatarPrompt(
  profile: Record<string, unknown>,
  audienceHint?: string,
): string {
  const name = pickProfileField(profile, 'name');
  const gender = pickProfileField(profile, 'gender');
  const age = pickProfileField(profile, 'age');
  const location = pickProfileField(profile, 'location');
  const personality = pickProfileField(profile, 'personality');
  const role = pickProfileField(
    profile,
    'jobTitle',
    'profession',
    'department',
    'industrySector',
  );
  const company = pickProfileField(profile, 'companyName');
  const hobby = pickProfileField(profile, 'hobby');

  const subject: string[] = [];
  if (name) subject.push(`Character name for reference only (do not write it in the image): ${name}.`);
  if (gender) subject.push(`Apparent gender: ${gender}.`);
  if (age) subject.push(`Apparent age: ${age}.`);
  if (role) subject.push(`Occupation / role: ${role}.`);
  if (company) subject.push(`Works at: ${company}.`);
  if (location) subject.push(`Looks like someone living in: ${location}.`);
  if (personality) subject.push(`Personality visible in expression and styling: ${personality}.`);
  if (hobby) subject.push(`Subtle hobby cue in clothing or grooming only if it still looks like a clean bust portrait: ${hobby}.`);
  if (audienceHint?.trim() && subject.length < 3) {
    subject.push(`Additional audience context: ${audienceHint.trim().slice(0, 400)}.`);
  }
  if (subject.length === 0) {
    subject.push('An adult professional whose look fits a typical UX research persona.');
  }

  return `${STYLE_LOCK}\n\nSubject:\n${subject.join('\n')}`;
}

export function resolveImageGenerationsUrl(chatCompletionsUrl: string, override?: string): string {
  if (override?.trim()) return override.trim();
  const trimmed = chatCompletionsUrl.replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) {
    return `${trimmed.slice(0, -'/chat/completions'.length)}/images/generations`;
  }
  return `${trimmed}/images/generations`;
}

export function sniffImageExt(buffer: Buffer): 'png' | 'jpg' | 'webp' | 'gif' | null {
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  if (
    buffer.length >= 12
    && buffer[0] === 0x52
    && buffer[1] === 0x49
    && buffer[2] === 0x46
    && buffer[3] === 0x46
    && buffer[8] === 0x57
    && buffer[9] === 0x45
    && buffer[10] === 0x42
    && buffer[11] === 0x50
  ) {
    return 'webp';
  }
  if (buffer.length >= 6 && buffer.subarray(0, 6).toString('ascii') === 'GIF87a') return 'gif';
  if (buffer.length >= 6 && buffer.subarray(0, 6).toString('ascii') === 'GIF89a') return 'gif';
  return null;
}

function decodeBase64Image(value: string): Buffer | null {
  const trimmed = value.trim();
  const dataUri = /^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/is.exec(trimmed);
  const b64 = (dataUri ? dataUri[1] : trimmed).replace(/\s/g, '');
  if (b64.length < 80 || /[^A-Za-z0-9+/=]/.test(b64)) return null;
  try {
    const buffer = Buffer.from(b64, 'base64');
    if (buffer.length < MIN_IMAGE_BYTES) return null;
    if (!sniffImageExt(buffer) && !dataUri) return null;
    return buffer;
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function collectImageCandidates(value: unknown, out: string[], depth = 0): void {
  if (depth > 8 || value == null) return;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (
      trimmed.startsWith('data:image/')
      || /^https?:\/\//i.test(trimmed)
      || (trimmed.length > 80 && /^[A-Za-z0-9+/=\s]+$/.test(trimmed))
    ) {
      out.push(trimmed);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectImageCandidates(item, out, depth + 1);
    return;
  }
  const record = asRecord(value);
  if (!record) return;
  for (const key of ['b64_json', 'b64', 'image', 'url', 'data']) {
    const field = record[key];
    if (typeof field === 'string' && field.trim()) out.push(field.trim());
  }
  for (const nested of Object.values(record)) {
    collectImageCandidates(nested, out, depth + 1);
  }
}

export function extractImageFromGenerationResponse(payload: unknown): Buffer | null {
  const candidates: string[] = [];
  collectImageCandidates(payload, candidates);
  for (const candidate of candidates) {
    const decoded = decodeBase64Image(candidate);
    if (decoded) return decoded;
  }
  return null;
}

function extractRemoteImageUrl(payload: unknown): string | null {
  const candidates: string[] = [];
  collectImageCandidates(payload, candidates);
  for (const candidate of candidates) {
    if (/^https?:\/\//i.test(candidate) && !candidate.startsWith('data:')) return candidate;
  }
  return null;
}

async function postJson(
  url: string,
  apiKey: string,
  body: unknown,
  timeoutMs: number,
): Promise<{ ok: boolean; status: number; json: unknown; text: string }> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text().catch(() => '');
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  return { ok: response.ok, status: response.status, json, text };
}

async function fetchRemoteImage(url: string, timeoutMs: number): Promise<Buffer | null> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) return null;
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < MIN_IMAGE_BYTES) return null;
  return sniffImageExt(buffer) ? buffer : null;
}

async function bufferFromPayload(payload: unknown, timeoutMs: number): Promise<Buffer | null> {
  const embedded = extractImageFromGenerationResponse(payload);
  if (embedded) return embedded;
  const remoteUrl = extractRemoteImageUrl(payload);
  if (!remoteUrl) return null;
  return fetchRemoteImage(remoteUrl, timeoutMs);
}

export async function requestGeneratedImage(prompt: string, config: ImageGenConfig): Promise<Buffer> {
  const timeoutMs = config.timeoutMs ?? IMAGE_GEN_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  const remaining = () => Math.max(1_000, deadline - Date.now());
  const imageUrl = resolveImageGenerationsUrl(config.chatCompletionsUrl, config.imageApiUrl);
  const errors: string[] = [];

  const imageAttempts = [
    { model: config.model, prompt, n: 1, size: '1024x1024', response_format: 'b64_json' },
    { model: config.model, prompt, n: 1, size: '1024x1024' },
  ];

  for (const body of imageAttempts) {
    if (Date.now() >= deadline) break;
    try {
      const result = await postJson(imageUrl, config.apiKey, body, remaining());
      if (!result.ok) {
        errors.push(`images/generations ${result.status}: ${result.text.slice(0, 240)}`);
        if (result.status === 404) break;
        continue;
      }
      const buffer = await bufferFromPayload(result.json, remaining());
      if (buffer) return buffer;
      errors.push('images/generations returned no image payload');
    } catch (err) {
      errors.push(`images/generations: ${(err as Error).message || 'request failed'}`);
    }
  }

  const chatAttempts = [
    {
      model: config.model,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.8,
      stream: false,
      modalities: ['text', 'image'],
    },
    {
      model: config.model,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.8,
      stream: false,
    },
  ];

  for (const body of chatAttempts) {
    if (Date.now() >= deadline) break;
    try {
      const result = await postJson(config.chatCompletionsUrl, config.apiKey, body, remaining());
      if (!result.ok) {
        errors.push(`chat/completions ${result.status}: ${result.text.slice(0, 240)}`);
        continue;
      }
      const buffer = await bufferFromPayload(result.json, remaining());
      if (buffer) return buffer;
      errors.push('chat/completions returned no image payload');
    } catch (err) {
      errors.push(`chat/completions: ${(err as Error).message || 'request failed'}`);
    }
  }

  throw new Error(`Image generation failed (${config.model}): ${errors.join(' | ')}`);
}

export async function saveGeneratedAvatar(buffer: Buffer): Promise<string> {
  const ext = sniffImageExt(buffer) ?? 'png';
  const filename = `draft-${randomUUID()}.${ext}`;
  const dir = join(process.cwd(), 'data', 'avatars');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, filename), buffer);
  return `/api/data/avatars/${filename}`;
}

export async function generatePersonaAvatar(
  profile: Record<string, unknown>,
  audienceHint?: string,
): Promise<string | undefined> {
  const { env } = await import('../../config/env.js');
  if (!env.LLM_API_KEY) return undefined;
  const prompt = buildPersonaAvatarPrompt(profile, audienceHint);
  const buffer = await requestGeneratedImage(prompt, {
    chatCompletionsUrl: env.LLM_API_URL,
    imageApiUrl: env.IMAGE_API_URL || undefined,
    apiKey: env.LLM_API_KEY,
    model: env.IMAGE_GEN_MODEL,
    timeoutMs: IMAGE_GEN_TIMEOUT_MS,
  });
  return saveGeneratedAvatar(buffer);
}
