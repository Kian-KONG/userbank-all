import { isRetriableError, normalizeError } from './errors';

export interface RetryOptions {
  maxRetries?: number;
  /**
   * Non-idempotent requests must not be replayed once the server started
   * producing output (e.g. any SSE event was received). Checked before retrying.
   */
  canRetry?: () => boolean;
  /** Runs before each retry, e.g. to clear partially streamed content. */
  onRetry?: () => void;
  /** Backoff delay for a zero-based attempt index. */
  backoffMs?: (attempt: number) => number;
}

function abortError(): DOMException {
  return new DOMException('Request was cancelled.', 'AbortError');
}

export function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function withRetry<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  signal: AbortSignal,
  options: RetryOptions = {},
): Promise<T> {
  const {
    maxRetries = 2,
    canRetry,
    onRetry,
    backoffMs = (attempt) => Math.pow(2, attempt) * 1000,
  } = options;
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal.aborted) throw abortError();
    try {
      return await fn(signal);
    } catch (e) {
      const appError = normalizeError(e, 'Unable to complete the request.');
      lastError = appError;
      if (
        attempt < maxRetries
        && isRetriableError(appError)
        && (canRetry?.() ?? true)
      ) {
        onRetry?.();
        await sleepWithAbort(backoffMs(attempt), signal);
        continue;
      }
      throw appError;
    }
  }
  throw lastError;
}