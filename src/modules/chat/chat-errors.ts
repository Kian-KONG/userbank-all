import type { FastifyReply } from 'fastify';

export type ChatDependency =
  | 'embedding'
  | 'llm'
  | 'database'
  | 'rag'
  | 'unknown';

export interface ChatDependencyErrorBody {
  error: string;
  dependency: ChatDependency;
  cause?: string;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

export function classifyChatDependencyError(err: unknown): ChatDependencyErrorBody {
  const cause = errorMessage(err);
  const lower = cause.toLowerCase();

  if (lower.includes('embedding')) {
    return {
      dependency: 'embedding',
      error: 'Embedding service is unavailable. Check EMBEDDING_API_URL, API key, and network access.',
      cause,
    };
  }

  if (lower.includes('llm api') || lower.includes('llm request timeout') || lower.includes('llm response')) {
    return {
      dependency: 'llm',
      error: 'LLM service is unavailable. Check LLM_API_URL, API key, and model name.',
      cause,
    };
  }

  if (
    lower.includes('postgres')
    || lower.includes('database')
    || lower.includes('connection refused')
    || lower.includes('drizzle')
    || lower.includes('savemessage')
  ) {
    return {
      dependency: 'database',
      error: 'Database is unavailable. Check DATABASE_URL and that PostgreSQL is running.',
      cause,
    };
  }

  if (lower.includes('rag') || lower.includes('retrieve')) {
    return {
      dependency: 'rag',
      error: 'RAG service is unavailable. Check RAG_SERVICE_URL and that userbank-rag is reachable.',
      cause,
    };
  }

  if (lower.includes('fetch failed') || lower.includes('econnrefused') || lower.includes('enotfound')) {
    return {
      dependency: 'unknown',
      error: 'An upstream HTTP service could not be reached. Check API URLs and network connectivity.',
      cause,
    };
  }

  return {
    dependency: 'unknown',
    error: 'Chat failed due to an upstream dependency error.',
    cause,
  };
}

export function sendChatDependencyError(reply: FastifyReply, err: unknown) {
  const body = classifyChatDependencyError(err);
  return reply.status(502).send(body);
}
