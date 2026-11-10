import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPersonaAvatarPrompt,
  extractImageFromGenerationResponse,
  pickProfileField,
  resolveImageGenerationsUrl,
  requestGeneratedImage,
  sniffImageExt,
} from '../../src/modules/persona/persona-avatar-gen.js';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('buildPersonaAvatarPrompt locks the seed-portrait style and includes profile cues', () => {
  const prompt = buildPersonaAvatarPrompt({
    name: 'Felix Weber',
    gender: 'male',
    age: 34,
    profession: 'Product designer',
    personality: 'calm, detail-oriented',
  });
  assert.match(prompt, /plain pure white background/i);
  assert.match(prompt, /head-and-shoulders/i);
  assert.match(prompt, /not photorealistic/i);
  assert.match(prompt, /Felix Weber/);
  assert.match(prompt, /Product designer/);
  assert.match(prompt, /34/);
  assert.match(prompt, /not anime/);
});

test('pickProfileField matches loosely keyed generator JSON', () => {
  assert.equal(pickProfileField({ 'Job Title': 'VP Engineering' }, 'jobTitle'), 'VP Engineering');
  assert.equal(pickProfileField({ profession: 'Nurse' }, 'jobTitle', 'profession'), 'Nurse');
});

test('resolveImageGenerationsUrl rewrites chat completions to images/generations', () => {
  assert.equal(
    resolveImageGenerationsUrl('https://aigc.bosch.com.cn/llmservice/api/v1/chat/completions'),
    'https://aigc.bosch.com.cn/llmservice/api/v1/images/generations',
  );
  assert.equal(
    resolveImageGenerationsUrl('https://example/v1/chat/completions', 'https://override/images'),
    'https://override/images',
  );
});

test('extractImageFromGenerationResponse reads OpenAI b64_json and Gemini data URLs', () => {
  const fromOpenAi = extractImageFromGenerationResponse({
    data: [{ b64_json: PNG_1X1.toString('base64') }],
  });
  assert.ok(fromOpenAi);
  assert.equal(sniffImageExt(fromOpenAi), 'png');

  const fromGemini = extractImageFromGenerationResponse({
    choices: [{
      message: {
        content: [
          { type: 'text', text: 'here you go' },
          { type: 'image_url', image_url: { url: `data:image/png;base64,${PNG_1X1.toString('base64')}` } },
        ],
      },
    }],
  });
  assert.ok(fromGemini);
  assert.equal(sniffImageExt(fromGemini), 'png');
});

test('requestGeneratedImage uses the image endpoint then falls back to chat completions', async () => {
  const original = globalThis.fetch;
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  (globalThis as { fetch: typeof fetch }).fetch = (async (input, init) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    calls.push({ url, body });
    if (url.includes('/images/generations')) {
      return new Response('not an image model', { status: 400 });
    }
    return new Response(JSON.stringify({
      choices: [{
        message: { images: [{ image_url: { url: `data:image/png;base64,${PNG_1X1.toString('base64')}` } }] },
      }],
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;

  try {
    const buffer = await requestGeneratedImage('draw a persona', {
      chatCompletionsUrl: 'https://aigc.example/v1/chat/completions',
      apiKey: 'test-key',
      model: 'qwen-image-3.0',
      timeoutMs: 5_000,
    });
    assert.equal(sniffImageExt(buffer), 'png');
    assert.ok(calls.some((call) => call.url.endsWith('/images/generations')));
    assert.ok(calls.some((call) => call.url.endsWith('/chat/completions')));
    assert.equal(calls.find((call) => call.url.endsWith('/chat/completions'))?.body.model, 'qwen-image-3.0');
  } finally {
    (globalThis as { fetch: typeof fetch }).fetch = original;
  }
});
