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

interface AppErrorOptions {
  code?: AppErrorCode;
  status?: number;
  retriable?: boolean;
  details?: string;
}

export class AppError extends Error {
  code: AppErrorCode;
  status?: number;
  retriable: boolean;
  details?: string;

  constructor(message: string, options: AppErrorOptions = {}) {
    super(message);
    this.name = 'AppError';
    this.code = options.code ?? 'unknown';
    this.status = options.status;
    this.retriable = options.retriable ?? false;
    this.details = options.details;
  }
}

function sanitizeMessage(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html')) return null;
  return trimmed.length > 240 ? `${trimmed.slice(0, 237)}...` : trimmed;
}

function extractMessage(payload: unknown): string | null {
  if (typeof payload === 'string') return sanitizeMessage(payload);
  if (!payload || typeof payload !== 'object') return null;

  const record = payload as Record<string, unknown>;
  for (const key of ['message', 'error', 'errorMessage', 'detail']) {
    const value = record[key];
    if (typeof value === 'string') {
      const message = sanitizeMessage(value);
      if (message) return message;
    }
  }

  if (Array.isArray(record.errors)) {
    for (const entry of record.errors) {
      if (typeof entry === 'string') {
        const message = sanitizeMessage(entry);
        if (message) return message;
      }

      if (entry && typeof entry === 'object' && 'message' in entry) {
        const message = sanitizeMessage(String((entry as { message?: unknown }).message ?? ''));
        if (message) return message;
      }
    }
  }

  return null;
}

async function readResponseMessage(response: Response): Promise<string | null> {
  const cloned = response.clone();
  try {
    const contentType = cloned.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      return extractMessage(await cloned.json());
    }
    return sanitizeMessage(await cloned.text());
  } catch {
    return null;
  }
}

export function createError(message: string, options: AppErrorOptions = {}): AppError {
  return new AppError(message, options);
}

export async function createHttpError(
  response: Response,
  fallbackMessage: string,
): Promise<AppError> {
  const serverMessage = await readResponseMessage(response);

  switch (response.status) {
    case 400:
    case 409:
    case 422:
      return new AppError(serverMessage || fallbackMessage, {
        code: 'unknown',
        status: response.status,
      });
    case 401:
      return new AppError('Your session has expired. Please sign in again.', {
        code: 'unauthorized',
        status: response.status,
      });
    case 403:
      return new AppError('You do not have permission to perform this action.', {
        code: 'forbidden',
        status: response.status,
      });
    case 404:
      return new AppError(serverMessage || 'The requested resource was not found.', {
        code: 'not-found',
        status: response.status,
      });
    case 408:
    case 504:
      return new AppError('The request timed out. Please try again.', {
        code: 'timeout',
        status: response.status,
        retriable: true,
      });
    case 413:
      return new AppError('The uploaded file is too large.', {
        code: 'payload-too-large',
        status: response.status,
      });
    case 429:
      return new AppError(serverMessage || 'Too many requests. Please try again shortly.', {
        code: 'rate-limited',
        status: response.status,
        retriable: true,
      });
    default:
      if (response.status >= 500) {
        return new AppError('The server is temporarily unavailable. Please try again later.', {
          code: 'server',
          status: response.status,
          retriable: true,
          details: serverMessage ?? undefined,
        });
      }

      return new AppError(serverMessage || fallbackMessage, {
        code: 'unknown',
        status: response.status,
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
    return new AppError('Network error. Please check your connection and try again.', {
      code: 'network',
      retriable: true,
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

export function getErrorMessage(
  error: unknown,
  fallbackMessage = DEFAULT_ERROR_MESSAGE,
): string {
  return normalizeError(error, fallbackMessage).message;
}

export function isRetriableError(error: unknown): boolean {
  return normalizeError(error).retriable;
}