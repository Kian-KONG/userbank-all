import { createAsyncThunk } from '@reduxjs/toolkit';
import type { AuthState } from '@/features/auth/model/types';
import { persistConversationStyle } from '@/lib/interview-style';
import { getErrorMessage, isRetriableError, normalizeError } from '@/lib/errors';
import { queryClient } from '@/lib/query-client';
import { getOrgQueryKeys } from '@/hooks/useOrgQueryKeys';
import { apiClient } from '@/services/api-client';
import { buildChatLlmPayload } from '@/lib/chat-model-lab';
import { readComposerChatModel } from '@/lib/chat-models';
import type { ChatMessage, Conversation, ConversationMessage, Message } from '@/types/chat';
import { beginChatStream, releaseChatStream } from './chat-runtime';
import {
  chatStreamAppend,
  chatStreamFailed,
  chatStreamMeta,
  chatStreamPersona,
  chatStreamStarted,
  chatStreamSucceeded,
  chatStreamTool,
  type ChatState,
} from './chat-slice';
import { patchConversationSummary, upsertConversation } from '@/features/chat/hooks/useConversationQueries';

type ChatRoot = { auth: AuthState; chat: ChatState };

let nextId = 1;
function makeId(): string {
  return `msg-${nextId++}`;
}

async function withRetry<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  signal: AbortSignal,
  maxRetries = 2,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal.aborted) throw new DOMException('Request was cancelled.', 'AbortError');
    try {
      return await fn(signal);
    } catch (e) {
      const appError = normalizeError(e, 'Unable to complete the request.');
      lastError = appError;
      if (attempt < maxRetries && isRetriableError(appError)) {
        await new Promise((r) => setTimeout(r, Math.pow(2, attempt) * 1000));
        continue;
      }
      throw appError;
    }
  }
  throw lastError;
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
        ...priorMessages.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content: input.content },
      ];

      const orgId = auth.organizationId;
      const me = orgId
        ? queryClient.getQueryData<{ canAccessChatModelLab?: boolean; canSwitchChatModel?: boolean }>(
          ['org-features', orgId],
        )
        : undefined;
      const canAccessLab = me?.canAccessChatModelLab ?? me?.canSwitchChatModel ?? false;
      const labPayload = canAccessLab ? buildChatLlmPayload(orgId) : undefined;
      const llmPayload = {
        model: readComposerChatModel(orgId),
        ...(labPayload?.llmApiUrl ? { llmApiUrl: labPayload.llmApiUrl } : {}),
        ...(labPayload?.llmApiKey ? { llmApiKey: labPayload.llmApiKey } : {}),
      };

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
              if (ac.signal.aborted) return;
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
        const queryKeys = getOrgQueryKeys();
        const cached = (getState() as ChatRoot).chat.messages;
        const lastAssistant = [...cached].reverse().find((message) => message.role === 'assistant');
        const now = new Date().toISOString();
        const summary = {
          title: nextTitle?.trim() || '',
          updatedAt: now,
          lastAssistantMessage: lastAssistant?.content.trim() || undefined,
        };
        const existing = queryClient.getQueryData<Conversation[]>(queryKeys.conversations)
          ?.find((item) => item.id === newConversationId);

        if (existing) {
          patchConversationSummary(queryClient, newConversationId, summary);
        } else {
          upsertConversation(queryClient, {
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

        queryClient.setQueryData<ConversationMessage[]>(
          queryKeys.conversationMessages(newConversationId),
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
    } finally {
      releaseChatStream(ac);
    }
  },
);
