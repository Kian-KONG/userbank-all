import type { Citation, RagEvidence, Usage } from '../types/chat';
import { createError } from '@/lib/errors';

export interface SSEPersonaResult {
  personaId: string;
  citations: Citation[];
  evidence?: RagEvidence;
  usage: Usage;
  answer: string;
}

export interface SSEChatResult {
  answer: string;
  conversationId?: string;
  title?: string;
  citations: Citation[];
  evidence?: RagEvidence;
  usage: Usage;
  personaResults: SSEPersonaResult[];
}

export interface SSEChunkHandler {
  (chunk: string, personaId?: string): void;
}

export interface SSEMetaHandler {
  (meta: {
    personaId?: string;
    conversationId?: string;
    title?: string;
    citations?: Citation[];
    evidence?: RagEvidence;
  }): void;
}

export interface SSEToolEvent {
  type: 'start' | 'result';
  personaId?: string;
  name: string;
  args?: Record<string, unknown>;
  ok?: boolean;
  summary?: string;
  citations?: Citation[];
}

function parseSseCitations(raw: unknown): Citation[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const citations: Citation[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.id !== 'string' || typeof rec.title !== 'string') continue;
    citations.push({
      id: rec.id,
      title: rec.title,
      snippet: typeof rec.snippet === 'string' ? rec.snippet : '',
      url: typeof rec.url === 'string' ? rec.url : undefined,
      score: typeof rec.score === 'number' ? rec.score : undefined,
    });
  }
  return citations;
}

export type SSEToolHandler = (event: SSEToolEvent) => void;

export async function parseChatSSE(
  response: Response,
  onChunk?: SSEChunkHandler,
  signal?: AbortSignal,
  onMeta?: SSEMetaHandler,
  onTool?: SSEToolHandler,
): Promise<SSEChatResult> {
  if (!response.body) {
    // The POST already reached the server; replaying it could duplicate the message.
    throw createError('The server returned an empty response.', {
      code: 'server',
      retriable: false,
    });
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let answer = '';
  let conversationId: string | undefined;
  let title: string | undefined;
  let citations: Citation[] = [];
  let evidence: RagEvidence | undefined;
  let usage: Usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
  let errorMessage: string | undefined;
  let currentPersonaId: string | undefined;
  const personaAnswers = new Map<string, string>();
  const personaResults: SSEPersonaResult[] = [];

  let buffer = '';

  const processEvent = (eventText: string) => {
    // SSE allows LF, CRLF and bare CR line endings.
    const lines = eventText.split(/\r\n|\r|\n/);
    let eventType = '';
    const dataLines: string[] = [];

    const handleData = (raw: string) => {
      if (raw === '[DONE]') return;

      try {
        const parsed = JSON.parse(raw);

        switch (eventType) {
          case 'meta':
            if (parsed.conversationId) conversationId = parsed.conversationId;
            if (typeof parsed.title === 'string' && parsed.title.trim()) {
              title = parsed.title.trim();
            }
            if (typeof parsed.personaId === 'string' && parsed.personaId) {
              currentPersonaId = parsed.personaId;
            }
            if (
              parsed.conversationId
              || (typeof parsed.title === 'string' && parsed.title.trim())
              || Array.isArray(parsed.citations)
              || parsed.evidence
            ) {
              const pid = typeof parsed.personaId === 'string' ? parsed.personaId : currentPersonaId;
              if (parsed.evidence) evidence = parsed.evidence;
              onMeta?.({
                personaId: pid,
                conversationId: typeof parsed.conversationId === 'string' ? parsed.conversationId : undefined,
                title: typeof parsed.title === 'string' ? parsed.title : undefined,
                citations: Array.isArray(parsed.citations) ? parsed.citations : undefined,
                evidence: parsed.evidence,
              });
            }
            break;
          case 'persona_done': {
            const pid = typeof parsed.personaId === 'string' ? parsed.personaId : currentPersonaId;
            if (pid) {
              personaResults.push({
                personaId: pid,
                citations: parsed.citations ?? [],
                evidence: parsed.evidence,
                usage: parsed.usage ?? { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
                answer: personaAnswers.get(pid) ?? '',
              });
            }
            break;
          }
          case 'tool_start':
            onTool?.({
              type: 'start',
              personaId: typeof parsed.personaId === 'string' ? parsed.personaId : currentPersonaId,
              name: typeof parsed.name === 'string' ? parsed.name : 'tool',
              args: parsed.args && typeof parsed.args === 'object' ? parsed.args : undefined,
            });
            break;
          case 'tool_result':
            onTool?.({
              type: 'result',
              personaId: typeof parsed.personaId === 'string' ? parsed.personaId : currentPersonaId,
              name: typeof parsed.name === 'string' ? parsed.name : 'tool',
              ok: parsed.ok !== false,
              summary: typeof parsed.summary === 'string' ? parsed.summary : undefined,
              citations: parseSseCitations(parsed.citations),
            });
            break;
          case 'result':
            if (parsed.citations) citations = parsed.citations;
            if (parsed.evidence) evidence = parsed.evidence;
            if (parsed.usage) usage = parsed.usage;
            if (typeof parsed.conversationId === 'string' && parsed.conversationId) {
              conversationId = parsed.conversationId;
            }
            if (typeof parsed.title === 'string' && parsed.title.trim()) {
              title = parsed.title.trim();
            }
            break;
          case 'error': {
            const errRaw = parsed.error || parsed.message || 'Unknown server error';
            const dep = typeof parsed.dependency === 'string' ? parsed.dependency : undefined;
            const cause = typeof parsed.cause === 'string' ? parsed.cause : undefined;
            if (import.meta.env?.DEV && (dep || cause)) {
              const meta = [dep, cause].filter(Boolean).join(' · ');
              errorMessage = meta ? `${errRaw} (${meta})` : String(errRaw);
            } else {
              errorMessage = String(errRaw);
            }
            break;
          }
          default:
            if (parsed.chunk) {
              const pid = typeof parsed.personaId === 'string' ? parsed.personaId : currentPersonaId;
              answer += parsed.chunk;
              if (pid) {
                personaAnswers.set(pid, (personaAnswers.get(pid) ?? '') + parsed.chunk);
              }
              onChunk?.(parsed.chunk, pid);
            }
        }
      } catch {
        // skip unparseable data
      }
    };

    for (const line of lines) {
      if (line.startsWith('event:')) {
        // Default events are unnamed per the SSE spec; treat "message" the
        // same way so explicit `event: message` chunk streams keep working.
        const name = line.slice(6).trim();
        eventType = name === 'message' ? '' : name;
        continue;
      }
      if (line.startsWith('data:')) {
        // The single optional space after the colon is not required by SSE.
        let value = line.slice(5);
        if (value.startsWith(' ')) value = value.slice(1);
        dataLines.push(value);
      }
    }

    if (dataLines.length === 0) return;
    // Per the SSE spec, multiple data lines join with newlines. Try the joined
    // payload first (pretty-printed JSON), then each line on its own so a
    // stream of independent JSON objects keeps working.
    const joined = dataLines.join('\n');
    try {
      JSON.parse(joined);
      handleData(joined);
    } catch {
      for (const dataLine of dataLines) handleData(dataLine);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    if (signal?.aborted) break;

    buffer += value;

    // Event boundaries are blank lines, with LF, CRLF or CR line endings.
    const parts = buffer.split(/\r\n\r\n|\n\n|\r\r/);
    buffer = parts.pop() || '';

    for (const part of parts) {
      if (signal?.aborted) break;
      if (part.trim()) processEvent(part);
    }
  }

  // After an abort the trailing buffer is stale: do not process it.
  if (!signal?.aborted && buffer.trim()) processEvent(buffer);

  if (errorMessage) {
    // Server-side LLM failures are not retriable: the message was already processed.
    throw createError(errorMessage, { code: 'server', retriable: false });
  }

  return { answer, conversationId, title, citations, evidence, usage, personaResults };
}
