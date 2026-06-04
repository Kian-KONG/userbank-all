import { request, type HttpClientOptions, type HttpClientResponse } from './httpClient.js';

const RETRIABLE_HTTP_STATUSES = new Set([429, 502, 503, 504]);

export interface ResilientRequestOptions extends Omit<HttpClientOptions, 'retries'> {
  urls: string[];
  /** Attempts per URL (0 = one try). Default 2 → 3 tries each. */
  retriesPerUrl?: number;
}

export function isRetriableUpstreamError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();

  if (
    lower.includes('fetch failed')
    || lower.includes('econnrefused')
    || lower.includes('enotfound')
    || lower.includes('timeout')
    || lower.includes('abort')
    || lower.includes('socket')
    || lower.includes('ssl')
  ) {
    return true;
  }

  const statusMatch = message.match(/HTTP (\d{3})/i);
  if (statusMatch) {
    return RETRIABLE_HTTP_STATUSES.has(Number(statusMatch[1]));
  }

  return false;
}

/** Alternate SiliconFlow host when the primary endpoint is unreachable. */
export function siliconflowAlternateUrl(url: string): string | null {
  if (url.includes('api.siliconflow.cn')) {
    return url.replace('api.siliconflow.cn', 'api-st.siliconflow.cn');
  }
  if (url.includes('api-st.siliconflow.cn')) {
    return url.replace('api-st.siliconflow.cn', 'api.siliconflow.cn');
  }
  return null;
}

export function upstreamUrlCandidates(primary: string, explicitFallback?: string): string[] {
  const urls = [primary];
  const auto = siliconflowAlternateUrl(primary);
  if (auto) urls.push(auto);
  if (explicitFallback && explicitFallback !== primary) {
    urls.push(explicitFallback);
  }
  return [...new Set(urls)];
}

export async function requestResilient<T = unknown>(
  options: ResilientRequestOptions,
): Promise<HttpClientResponse<T>> {
  const { urls, retriesPerUrl = 2, ...requestOptions } = options;
  const errors: string[] = [];

  for (const url of urls) {
    try {
      return await request<T>(url, {
        ...requestOptions,
        retries: retriesPerUrl,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push(`${url}: ${message}`);
      if (!isRetriableUpstreamError(err)) {
        break;
      }
    }
  }

  throw new Error(errors.join(' | '));
}
