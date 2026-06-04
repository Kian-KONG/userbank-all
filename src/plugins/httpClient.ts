import { env } from '../config/env.js';

const DEFAULT_TIMEOUT = 30_000;
const MAX_RETRIES = 2;
const RETRIABLE_HTTP_STATUSES = new Set([429, 502, 503, 504]);

export interface HttpClientOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string | FormData | null;
  timeout?: number;
  retries?: number;
}

export interface HttpClientResponse<T = any> {
  ok: boolean;
  status: number;
  data: T;
}

export async function request<T = any>(
  url: string,
  options: HttpClientOptions = {},
): Promise<HttpClientResponse<T>> {
  const {
    method = 'GET',
    headers = {},
    body = null,
    timeout = DEFAULT_TIMEOUT,
    retries = MAX_RETRIES,
  } = options;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`Request timeout after ${timeout}ms`)), timeout);

    try {
      const response = await fetch(url, {
        method,
        headers: body instanceof FormData
          ? { ...headers }
          : { 'Content-Type': 'application/json', ...headers },
        body,
        signal: controller.signal,
      });

      let data: T;
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        data = await response.json() as T;
      } else {
        data = await response.text() as unknown as T;
      }

      if (!response.ok) {
        const httpError = new Error(`HTTP ${response.status}: ${JSON.stringify(data)}`);
        lastError = httpError;
        if (RETRIABLE_HTTP_STATUSES.has(response.status) && attempt < retries) {
          const delay = Math.min(1000 * 2 ** attempt, 8000);
          await new Promise(r => setTimeout(r, delay));
          continue;
        }
        throw httpError;
      }

      return { ok: true, status: response.status, data };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err), { cause: err });
      if (attempt < retries) {
        const delay = Math.min(1000 * 2 ** attempt, 8000);
        await new Promise(r => setTimeout(r, delay));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError ?? new Error('Request failed');
}

export async function requestStream(
  url: string,
  options: HttpClientOptions = {},
): Promise<ReadableStream<Uint8Array>> {
  const {
    method = 'POST',
    headers = {},
    body = null,
    timeout = 60_000,
  } = options;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body,
      signal: controller.signal,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Stream HTTP ${response.status}: ${text}`);
    }

    if (!response.body) {
      throw new Error('Response body is null');
    }

    return response.body;
  } finally {
    clearTimeout(timer);
  }
}
