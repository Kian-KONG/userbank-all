import { createAsyncThunk } from '@reduxjs/toolkit';
import type { AuthState } from '@/features/auth/model/types';
import { persistConversationStyle } from '@/lib/interview-style';
import { api } from '@/app/api';
import type { RootState } from '@/app/store';
import { getErrorMessage } from '@/lib/errors';
import { withRetry } from '@/lib/retry';
import { apiClient } from '@/services/api-client';
import { buildChatLlmPayload } from '@/lib/chat-model-lab';
import { resolveComposerChatModel } from '@/lib/chat-models';
import type { MeResponse } from '@/types/org';
import type { ChatMessage, Message } from '@/types/chat';
import { beginChatStream, releaseChatStream } from './chat-runtime';
import {
  LAB_PERMISSION_PENDING_MESSAGE,
  resolveChatLlmPayload,
  type ChatLlmPayload,
} from './chat-llm';
import {
  chatStreamAppend,
  chatStreamFailed,
  chatStreamMeta,
  chatStreamPersona,
  chatStreamResetContent,
  chatStreamStarted,
  chatStreamSucceeded,
  chatStreamTool,
  type ChatState,
} from './chat-slice';
import {
  patchConversationSummary,
  selectCachedConversations,
  upsertConversation,
  writeConversationMessages,
} from '@/features/chat/hooks/useConversationQueries';

type ChatRoot = { auth: AuthState; chat: ChatState };

function makeId(): string {
  return crypto.randomUUID();
}

const ME_WAIT_TIMEOUT_MS = 8000;
const ME_POLL_INTERVAL_MS = 100;

function selectOrgFeatures(getState: () => unknown, orgId: string): MeResponse | undefined {
  return api.endpoints.getOrgFeatures.select(orgId)(getState() as RootState).data;
}

/** Wait for the in-flight me query instead of silently ignoring lab settings. */
async function waitForOrgFeatures(
  getState: () => unknown,
  orgId: string,
  signal: AbortSignal,
): Promise<MeResponse | undefined> {
  const deadline = Date.now() + ME_WAIT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (signal.aborted) return undefined;
    const me = selectOrgFeatures(getState, orgId);
    if (me) return me;
    await new Promise((resolve) => setTimeout(resolve, ME_POLL_INTERVAL_MS));
  }
  return selectOrgFeatures(getState, orgId);
}

export const sendMessage = createAsyncThunk(
  'chat/sendMessage',
  async (
    input: { content: string; personaIds?: string[] },
    { getState, dispatch },
  ) => {
    const { chat, auth } = getState() as ChatRoot;
    if (chat.status === 'streaming') {
      return;
    }

    const effectivePersonaIds = input.personaIds?.length
      ? input.personaIds
      : chat.selectedPersonaIds.length > 0
        ? chat.selectedPersonaIds
        : [];

    if (effectivePersonaIds.length === 0) {
      return;
    }

    const ac = beginChatStream();
    const priorMessages = chat.messages;
    const conversationId = chat.conversationId;
    const interviewStyle = chat.interviewStyle;

    // Resolve the LLM settings before touching the UI so a rejected send does
    // not leave phantom messages behind.
    const orgId = auth.organizationId;
    const labPayload = buildChatLlmPayload(orgId) as ChatLlmPayload | undefined;
    let me = orgId ? selectOrgFeatures(getState, orgId) : undefined;
    const resolve = () => resolveChatLlmPayload({
      me,
      hasOrg: Boolean(orgId),
      labPayload,
      composerModel: resolveComposerChatModel(orgId, me?.chatModels ?? []),
    });
    let resolution = resolve();
    if (resolution.kind === 'pending' && orgId) {
      me = await waitForOrgFeatures(getState, orgId, ac.signal);
      if (ac.signal.aborted) {
        releaseChatStream(ac);
        return;
      }
      resolution = resolve();
      if (resolution.kind === 'pending') {
        releaseChatStream(ac);
        dispatch(chatStreamFailed(LAB_PERMISSION_PENDING_MESSAGE));
        return;
      }
    }
    if (resolution.kind === 'error') {
      releaseChatStream(ac);
      dispatch(chatStreamFailed(resolution.message));
      return;
    }
    if (resolution.kind !== 'ready') {
      // Unreachable: pending is handled above. Guard for type narrowing.
      releaseChatStream(ac);
      dispatch(chatStreamFailed(LAB_PERMISSION_PENDING_MESSAGE));
      return;
    }
    const llmPayload = resolution.payload;
    // The server assigns the conversation id in the first meta event; keep it
    // so a later failure can still refresh the draft conversation cache.
    let streamedConversationId: string | null = null;

    const userMsg: ChatMessage = {
      id: makeId(),
      role: 'user',
      content: input.content,
      timestamp: Date.now(),
    };

    const assistantMsgs: ChatMessage[] = effectivePersonaIds.map((personaId) => ({
      id: makeId(),
      role: 'assistant' as const,
      content: '',
      personaId,
      timestamp: Date.now(),
    }));

    const assistantIdByPersona = new Map(
      assistantMsgs.map((m) => [m.personaId!, m.id]),
    );

    dispatch(chatStreamStarted({
      userMsg,
      assistantMsgs,
      streamingPersonaId: effectivePersonaIds[0] ?? null,
    }));

    try {
      const apiMessages: Message[] = [
        // Empty assistant placeholders from an interrupted stream must not be
        // replayed to the API as empty turns.
        ...priorMessages
          .filter((m) => m.content.trim().length > 0)
          .map((m) => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content: input.content },
      ];

      // The chat POST is not idempotent: once any SSE event arrived the server
      // already processed the message, so a retry would duplicate it.
      let receivedStreamEvent = false;
      let draftUpserted = false;

      const res = await withRetry(
        (signal) =>
          apiClient.chat(
            {
              messages: apiMessages,
              conversationId: conversationId ?? undefined,
              personaIds: effectivePersonaIds,
              styleId: interviewStyle,
              ...llmPayload,
            },
            (chunk: string, personaId?: string) => {
              receivedStreamEvent = true;
              if (ac.signal.aborted) return;
              if (personaId) {
                dispatch(chatStreamPersona(personaId));
              }
              const targetId = personaId
                ? assistantIdByPersona.get(personaId)
                : assistantMsgs[assistantMsgs.length - 1]?.id;
              if (!targetId) return;
              dispatch(chatStreamAppend({ targetId, chunk }));
            },
            signal,
            (meta) => {
              receivedStreamEvent = true;
              if (ac.signal.aborted) return;
              if (meta.conversationId && !conversationId && !draftUpserted) {
                streamedConversationId = meta.conversationId;
                draftUpserted = true;
                const now = new Date().toISOString();
                // Surface the new conversation in the sidebar immediately so a
                // mid-stream failure does not lose the thread.
                upsertConversation({
                  id: meta.conversationId,
                  title: meta.title?.trim() || '',
                  personaId: effectivePersonaIds[0] ?? null,
                  personaIds: effectivePersonaIds,
                  mode: effectivePersonaIds.length > 1 ? 'group' : 'single',
                  styleId: interviewStyle,
                  createdAt: now,
                  updatedAt: now,
                });
              }
              if ((!meta.citations || meta.citations.length === 0) && !meta.evidence) return;
              const targetId = meta.personaId
                ? assistantIdByPersona.get(meta.personaId)
                : assistantMsgs[assistantMsgs.length - 1]?.id;
              if (!targetId) return;
              dispatch(chatStreamMeta({
                targetId,
                citations: meta.citations,
                evidence: meta.evidence,
              }));
            },
            (event) => {
              receivedStreamEvent = true;
              if (ac.signal.aborted) return;
              if (event.personaId) {
                dispatch(chatStreamPersona(event.personaId));
              }
              const targetId = event.personaId
                ? assistantIdByPersona.get(event.personaId)
                : assistantMsgs[assistantMsgs.length - 1]?.id;
              if (!targetId) return;
              const query = typeof event.args?.query === 'string' ? event.args.query.trim() : '';
              dispatch(chatStreamTool({
                targetId,
                trace: event.type === 'start'
                  ? {
                    name: event.name,
                    status: 'running',
                    query: query || undefined,
                  }
                  : {
                    name: event.name,
                    status: event.ok === false ? 'error' : 'done',
                    summary: event.summary,
                    citations: event.citations,
                  },
              }));
            },
          ),
        ac.signal,
        {
          canRetry: () => !receivedStreamEvent,
          onRetry: () => {
            // Defensive: never append a retried stream onto partial content.
            for (const message of assistantMsgs) {
              dispatch(chatStreamResetContent(message.id));
            }
          },
        },
      );

      if (ac.signal.aborted) return;

      const newConversationId = res.conversationId ?? conversationId;
      const nextTitle = res.title?.trim()
        || (getState() as ChatRoot).chat.conversationTitle;
      const results: Record<string, {
        citations: typeof res.citations;
        evidence?: typeof res.evidence;
        usage: typeof res.usage;
      }> = {};
      for (const result of res.personaResults ?? []) {
        results[result.personaId] = {
          citations: result.citations,
          evidence: result.evidence,
          usage: result.usage,
        };
      }

      dispatch(chatStreamSucceeded({
        conversationId: newConversationId,
        title: nextTitle,
        selectedPersonaIds: effectivePersonaIds,
        results,
        fallbackCitations: res.citations,
        fallbackEvidence: res.evidence,
        fallbackUsage: res.usage,
      }));

      if (newConversationId) {
        persistConversationStyle(newConversationId, interviewStyle);
        const cached = (getState() as ChatRoot).chat.messages;
        const lastAssistant = [...cached].reverse().find((message) => message.role === 'assistant');
        const now = new Date().toISOString();
        const summary = {
          title: nextTitle?.trim() || '',
          updatedAt: now,
          lastAssistantMessage: lastAssistant?.content.trim() || undefined,
        };
        const existing = selectCachedConversations()
          ?.find((item) => item.id === newConversationId);

        if (existing) {
          patchConversationSummary(newConversationId, summary);
        } else {
          upsertConversation({
            id: newConversationId,
            title: summary.title,
            lastAssistantMessage: summary.lastAssistantMessage,
            personaId: effectivePersonaIds[0] ?? null,
            personaIds: effectivePersonaIds,
            mode: effectivePersonaIds.length > 1 ? 'group' : 'single',
            styleId: interviewStyle,
            createdAt: now,
            updatedAt: now,
          });
        }

        writeConversationMessages(
          newConversationId,
          cached.map((message) => ({
            id: message.id,
            conversationId: newConversationId,
            role: message.role,
            content: message.content,
            personaId: message.personaId,
            citations: message.citations,
            evidence: message.evidence,
            createdAt: new Date(message.timestamp).toISOString(),
          })),
        );
      }
    } catch (e) {
      if (ac.signal.aborted) return;
      dispatch(chatStreamFailed(getErrorMessage(e, 'Unable to send your message right now.')));
      if (streamedConversationId) {
        // The server already stored the user message (and any partial answer):
        // refresh the list so the draft conversation reflects server state.
        dispatch(api.util.invalidateTags([{ type: 'Conversations', id: orgId ?? 'anonymous' }]));
      }
    } finally {
      releaseChatStream(ac);
    }
  },
);
