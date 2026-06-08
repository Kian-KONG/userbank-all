import type { FastifyReply } from 'fastify';

export type ChatDependency =
  | 'embedding'
  | 'reranker'
  | 'llm'
  | 'database'
  | 'vector_store'
  | 'redis'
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

  if (lower.includes('rerank')) {
    return {
      dependency: 'reranker',
      error: 'Reranker service is unavailable. Check RERANKER_API_URL and API key.',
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

  if (lower.includes('redis') || lower.includes('bullmq')) {
    return {
      dependency: 'redis',
      error: 'Redis is unavailable. Check REDIS_URL and that Redis is running.',
      cause,
    };
  }

  if (lower.includes('vector') || lower.includes('pgvector') || lower.includes('search')) {
    return {
      dependency: 'vector_store',
      error: 'Vector search is unavailable. Check the database and vector store configuration.',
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
