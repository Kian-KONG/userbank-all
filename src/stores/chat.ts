import { create } from 'zustand';
import type { ChatMessage, ChatStatus, Message } from '@/types/chat';
import {
  persistConversationStyle,
  type InterviewStyle,
} from '@/lib/interview-style';
import { getErrorMessage, isRetriableError, normalizeError } from '@/lib/errors';
import { queryClient } from '@/lib/query-client';
import { getOrgQueryKeys } from '@/hooks/useOrgQueryKeys';
import { apiClient } from '@/services/api-client';
import { buildChatLlmPayload } from '@/lib/chat-model-lab';
import { readComposerChatModel } from '@/lib/chat-models';
import { useAuthStore } from '@/stores/auth';

let nextId = 1;
function makeId(): string {
  return `msg-${nextId++}`;
}

let activeAbortController: AbortController | null = null;

function cancelActiveStream() {
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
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

const LAST_PERSONA_KEY = 'lastPersonaId';

function persistLastPersona(ids: string[]) {
  if (ids[0]) localStorage.setItem(LAST_PERSONA_KEY, ids[0]);
}

export function getLastPersonaId(): string | null {
  return localStorage.getItem(LAST_PERSONA_KEY);
}

interface DraftConversation {
  personaIds: string[];
  style: InterviewStyle;
}

interface ChatState {
  messages: ChatMessage[];
  status: ChatStatus;
  error: string | null;
  conversationId: string | null;
  conversationTitle: string | null;
  draftConversation: DraftConversation | null;
  selectedPersonaIds: string[];
  streamingPersonaId: string | null;
  streamingMessageIds: string[];
  interviewStyle: InterviewStyle;
  send: (content: string, personaIds?: string[]) => Promise<void>;
  clearMessages: () => void;
  setSelectedPersonaIds: (ids: string[]) => void;
  setSelectedPersonaIdsSilent: (ids: string[]) => void;
  setSelectedPersona: (id: string) => void;
  setSelectedPersonaSilent: (id: string) => void;
  setInterviewStyle: (style: InterviewStyle) => void;
  startDraftConversation: (personaIds: string[], style: InterviewStyle) => void;
  clearDraftConversation: () => void;
  loadConversation: (
    messages: ChatMessage[],
    conversationId: string,
    title?: string,
    personaIds?: string[],
  ) => void;
}

export const useChatStore = create<ChatState>((set, get) => ({
  messages: [],
  status: 'idle',
  error: null,
  conversationId: null,
  conversationTitle: null,
  draftConversation: null,
  selectedPersonaIds: [],
  streamingPersonaId: null,
  streamingMessageIds: [],
  interviewStyle: 'interview_b2b',

  send: async (content, personaIds) => {
    const { messages, conversationId, status, interviewStyle, selectedPersonaIds } = get();
    if (status === 'streaming') return;

    cancelActiveStream();

    const ac = new AbortController();
    activeAbortController = ac;

    const effectivePersonaIds = personaIds?.length
      ? personaIds
      : selectedPersonaIds.length > 0
        ? selectedPersonaIds
        : [];

    if (effectivePersonaIds.length === 0) {
      return;
    }

    const userMsg: ChatMessage = {
      id: makeId(),
      role: 'user',
      content,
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

    set({
      messages: [...messages, userMsg, ...assistantMsgs],
      status: 'streaming',
      error: null,
      draftConversation: null,
      streamingPersonaId: effectivePersonaIds[0] ?? null,
      streamingMessageIds: assistantMsgs.map((m) => m.id),
    });

    try {
      const apiMessages: Message[] = [
        ...messages.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content },
      ];

      const orgId = useAuthStore.getState().organizationId;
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
                set({ streamingPersonaId: personaId });
              }
              const targetId = personaId ? assistantIdByPersona.get(personaId) : assistantMsgs[assistantMsgs.length - 1]?.id;
              if (!targetId) return;
              set((s) => ({
                messages: s.messages.map((m) =>
                  m.id === targetId ? { ...m, content: m.content + chunk } : m,
                ),
              }));
            },
            signal,
            (meta) => {
              if (ac.signal.aborted) return;
              if ((!meta.citations || meta.citations.length === 0) && !meta.evidence) return;
              const targetId = meta.personaId
                ? assistantIdByPersona.get(meta.personaId)
                : assistantMsgs[assistantMsgs.length - 1]?.id;
              if (!targetId) return;
              set((s) => ({
                messages: s.messages.map((m) =>
                  m.id === targetId
                    ? {
                      ...m,
                      ...(meta.citations && meta.citations.length > 0 ? { citations: meta.citations } : {}),
                      ...(meta.evidence ? { evidence: meta.evidence } : {}),
                    }
                    : m,
                ),
              }));
            },
          ),
        ac.signal,
      );

      if (ac.signal.aborted) return;

      const newConversationId = res.conversationId ?? conversationId;
      const nextTitle = res.title?.trim() || get().conversationTitle;
      const personaResultMap = new Map(
        (res.personaResults ?? []).map((r) => [r.personaId, r]),
      );

      set((s) => ({
        messages: s.messages.map((m) => {
          if (m.role !== 'assistant' || !m.personaId) return m;
          const result = personaResultMap.get(m.personaId);
          if (!result) return m;
          return {
            ...m,
            citations: result.citations.length > 0 ? result.citations : res.citations,
            evidence: result.evidence ?? res.evidence ?? m.evidence,
            usage: result.usage.total_tokens > 0 ? result.usage : res.usage,
          };
        }),
        status: 'idle',
        conversationId: newConversationId,
        conversationTitle: nextTitle,
        selectedPersonaIds: effectivePersonaIds.length > 0 ? effectivePersonaIds : s.selectedPersonaIds,
        streamingPersonaId: null,
        streamingMessageIds: [],
      }));

      if (newConversationId) {
        persistConversationStyle(newConversationId, interviewStyle);
        void queryClient.invalidateQueries({ queryKey: getOrgQueryKeys().conversations });
      }
    } catch (e) {
      if (ac.signal.aborted) return;
      set({
        status: 'error',
        error: getErrorMessage(e, 'Unable to send your message right now.'),
        streamingPersonaId: null,
        streamingMessageIds: [],
      });
    } finally {
      if (activeAbortController === ac) {
        activeAbortController = null;
      }
    }
  },

  clearMessages: () => {
    cancelActiveStream();
    set({
      messages: [],
      status: 'idle',
      error: null,
      conversationId: null,
      conversationTitle: null,
      draftConversation: null,
      streamingPersonaId: null,
      streamingMessageIds: [],
    });
  },

  setSelectedPersonaIds: (ids) => {
    cancelActiveStream();
    persistLastPersona(ids);
    set({
      selectedPersonaIds: ids,
      messages: [],
      conversationId: null,
      conversationTitle: null,
      draftConversation: null,
      streamingPersonaId: null,
      streamingMessageIds: [],
    });
  },

  setSelectedPersonaIdsSilent: (ids) => {
    persistLastPersona(ids);
    set({ selectedPersonaIds: ids });
  },

  setSelectedPersona: (id) => {
    get().setSelectedPersonaIds([id]);
  },

  setSelectedPersonaSilent: (id) => {
    persistLastPersona([id]);
    set({ selectedPersonaIds: [id], draftConversation: null });
  },

  setInterviewStyle: (style) => {
    set({ interviewStyle: style });
  },

  startDraftConversation: (personaIds, style) => {
    cancelActiveStream();
    persistLastPersona(personaIds);
    set({
      selectedPersonaIds: personaIds,
      interviewStyle: style,
      messages: [],
      status: 'idle',
      error: null,
      conversationId: null,
      conversationTitle: null,
      draftConversation: { personaIds, style },
      streamingPersonaId: null,
      streamingMessageIds: [],
    });
  },

  clearDraftConversation: () => {
    set({ draftConversation: null });
  },

  loadConversation: (messages, conversationId, title, personaIds) => {
    cancelActiveStream();
    set({
      messages,
      conversationId,
      conversationTitle: title ?? null,
      draftConversation: null,
      status: 'idle',
      error: null,
      streamingPersonaId: null,
      streamingMessageIds: [],
      ...(personaIds && personaIds.length > 0 ? { selectedPersonaIds: personaIds } : {}),
    });
  },
}));

/** Primary persona for backward-compatible single-persona UI */
export function usePrimaryPersonaId(): string {
  return useChatStore((s) => s.selectedPersonaIds[0] ?? '');
}
