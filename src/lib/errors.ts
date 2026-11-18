const DEFAULT_ERROR_MESSAGE = 'Something went wrong. Please try again.';

export type AppErrorCode =
  | 'aborted'
  | 'network'
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'payload-too-large'
  | 'rate-limited'
  | 'timeout'
  | 'server'
  | 'unknown';

export type AppErrorDependency =
  | 'embedding'
  | 'reranker'
  | 'llm'
  | 'database'
  | 'vector_store'
  | 'redis'
  | 'logto'
  | 'unknown'
  | string;

interface AppErrorOptions {
  code?: AppErrorCode;
  status?: number;
  retriable?: boolean;
  details?: string;
  dependency?: AppErrorDependency;
}

export class AppError extends Error {
  code: AppErrorCode;
  status?: number;
  retriable: boolean;
  details?: string;
  dependency?: AppErrorDependency;

  constructor(message: string, options: AppErrorOptions = {}) {
    super(message);
    this.name = 'AppError';
    this.code = options.code ?? 'unknown';
    this.status = options.status;
    this.retriable = options.retriable ?? false;
    this.details = options.details;
    this.dependency = options.dependency;
  }
}

function sanitizeMessage(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html')) return null;
  return trimmed.length > 240 ? `${trimmed.slice(0, 237)}...` : trimmed;
}

interface ApiErrorPayload {
  primaryMessage: string | null;
  dependency?: AppErrorDependency;
  cause?: string;
}

function extractPayload(record: Record<string, unknown>): ApiErrorPayload {
  let primaryMessage: string | null = null;
  for (const key of ['error', 'message', 'errorMessage', 'detail']) {
    const value = record[key];
    if (typeof value === 'string') {
      const message = sanitizeMessage(value);
      if (message) {
        primaryMessage = message;
        break;
      }
    }
  }

  if (!primaryMessage && Array.isArray(record.errors)) {
    for (const entry of record.errors) {
      if (typeof entry === 'string') {
        const message = sanitizeMessage(entry);
        if (message) {
          primaryMessage = message;
          break;
        }
      }

      if (entry && typeof entry === 'object' && 'message' in entry) {
        const message = sanitizeMessage(String((entry as { message?: unknown }).message ?? ''));
        if (message) {
          primaryMessage = message;
          break;
        }
      }
    }
  }

  const dependency =
    typeof record.dependency === 'string' ? (record.dependency as AppErrorDependency) : undefined;
  const cause = typeof record.cause === 'string' ? sanitizeMessage(record.cause) ?? undefined : undefined;

  if (dependency && typeof record.error === 'string') {
    const structured = sanitizeMessage(record.error);
    if (structured) {
      return { primaryMessage: structured, dependency, cause };
    }
  }

  return { primaryMessage, dependency, cause };
}

async function readApiErrorPayload(response: Response): Promise<ApiErrorPayload> {
  const cloned = response.clone();
  try {
    const contentType = cloned.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const json = await cloned.json();
      if (json && typeof json === 'object') {
        return extractPayload(json as Record<string, unknown>);
      }
      return { primaryMessage: null };
    }
    const text = sanitizeMessage(await cloned.text());
    return { primaryMessage: text };
  } catch {
    return { primaryMessage: null };
  }
}

function inferLogtoDependency(message: string | null | undefined): AppErrorDependency | undefined {
  if (!message) return undefined;
  const lower = message.toLowerCase();
  if (lower.includes('authentication') || lower.includes('logto') || lower.includes('token')) {
    return 'logto';
  }
  return undefined;
}

export function createError(message: string, options: AppErrorOptions = {}): AppError {
  return new AppError(message, options);
}

export async function createHttpError(
  response: Response,
  fallbackMessage: string,
): Promise<AppError> {
  const { primaryMessage, dependency, cause } = await readApiErrorPayload(response);

  switch (response.status) {
    case 400:
    case 409:
    case 422:
      return new AppError(primaryMessage || fallbackMessage, {
        code: 'unknown',
        status: response.status,
        details: cause,
        dependency,
      });
    case 401:
      return new AppError('Your session has expired. Please sign in again.', {
        code: 'unauthorized',
        status: response.status,
        dependency: dependency ?? 'logto',
        details: primaryMessage ?? undefined,
      });
    case 403:
      return new AppError('You do not have permission to perform this action.', {
        code: 'forbidden',
        status: response.status,
        details: primaryMessage ?? undefined,
      });
    case 404:
      return new AppError(primaryMessage || 'The requested resource was not found.', {
        code: 'not-found',
        status: response.status,
        details: cause,
      });
    case 408:
    case 504:
      return new AppError('The request timed out. Please try again.', {
        code: 'timeout',
        status: response.status,
        retriable: true,
        details: primaryMessage ?? undefined,
      });
    case 413:
      return new AppError('The uploaded file is too large.', {
        code: 'payload-too-large',
        status: response.status,
      });
    case 429:
      return new AppError(primaryMessage || 'Too many requests. Please try again shortly.', {
        code: 'rate-limited',
        status: response.status,
        retriable: true,
      });
    case 502:
      return new AppError(
        primaryMessage || 'An upstream service failed. Please try again later.',
        {
          code: 'server',
          status: response.status,
          retriable: true,
          details: cause ?? undefined,
          dependency,
        },
      );
    case 503:
      return new AppError(
        primaryMessage || 'A required service is temporarily unavailable.',
        {
          code: 'server',
          status: response.status,
          retriable: true,
          details: cause ?? undefined,
          dependency: dependency ?? inferLogtoDependency(primaryMessage),
        },
      );
    default:
      if (response.status >= 500) {
        const useStructured = Boolean(dependency && primaryMessage);
        return new AppError(
          useStructured
            ? primaryMessage!
            : 'The server is temporarily unavailable. Please try again later.',
          {
            code: 'server',
            status: response.status,
            retriable: true,
            details: cause ?? (useStructured ? undefined : primaryMessage ?? undefined),
            dependency,
          },
        );
      }

      return new AppError(primaryMessage || fallbackMessage, {
        code: 'unknown',
        status: response.status,
        details: cause,
        dependency,
      });
  }
}

export function normalizeError(
  error: unknown,
  fallbackMessage = DEFAULT_ERROR_MESSAGE,
): AppError {
  if (error instanceof AppError) return error;

  if (error instanceof DOMException && error.name === 'AbortError') {
    return new AppError('Request was cancelled.', { code: 'aborted' });
  }

  if (error instanceof TypeError) {
    const detail = sanitizeMessage(error.message);
    const message = detail
      ? `Network error. Please check your connection and try again. (${detail})`
      : 'Network error. Please check your connection and try again.';
    return new AppError(message, {
      code: 'network',
      retriable: true,
      details: detail ?? undefined,
    });
  }

  if (error instanceof Error) {
    const message = sanitizeMessage(error.message);
    return new AppError(message || fallbackMessage, { code: 'unknown' });
  }

  if (typeof error === 'string') {
    return new AppError(sanitizeMessage(error) || fallbackMessage, { code: 'unknown' });
  }

  return new AppError(fallbackMessage, { code: 'unknown' });
}

/** User-facing text with HTTP status / dependency / cause in dev or for upstream failures. */
export function formatErrorForDisplay(
  error: unknown,
  fallbackMessage = DEFAULT_ERROR_MESSAGE,
): string {
  const appError = normalizeError(error, fallbackMessage);
  const showMeta =
    import.meta.env?.DEV
    || Boolean(appError.dependency)
    || appError.status === 502
    || (appError.code === 'server' && Boolean(appError.details));

  if (!showMeta) {
    return appError.message;
  }

  const meta: string[] = [];
  if (appError.status) meta.push(`HTTP ${appError.status}`);
  if (appError.dependency) meta.push(String(appError.dependency));
  if (appError.details && appError.details !== appError.message) {
    meta.push(appError.details);
  }

  if (meta.length === 0) {
    return appError.message;
  }

  return `${appError.message} (${meta.join(' · ')})`;
}

export function getErrorMessage(
  error: unknown,
  fallbackMessage = DEFAULT_ERROR_MESSAGE,
): string {
  return formatErrorForDisplay(error, fallbackMessage);
}

export function isRetriableError(error: unknown): boolean {
  return normalizeError(error).retriable;
}
