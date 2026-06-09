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

function persistLastPersona(id: string) {
  if (id) localStorage.setItem(LAST_PERSONA_KEY, id);
}

export function getLastPersonaId(): string | null {
  return localStorage.getItem(LAST_PERSONA_KEY);
}

interface ChatState {
  messages: ChatMessage[];
  status: ChatStatus;
  error: string | null;
  conversationId: string | null;
  conversationTitle: string | null;
  draftConversation: { personaId: string; style: InterviewStyle } | null;
  selectedPersonaId: string;
  interviewStyle: InterviewStyle;
  send: (content: string, collectionId?: string, personaId?: string) => Promise<void>;
  clearMessages: () => void;
  setSelectedPersona: (id: string) => void;
  setSelectedPersonaSilent: (id: string) => void;
  setInterviewStyle: (style: InterviewStyle) => void;
  startDraftConversation: (personaId: string, style: InterviewStyle) => void;
  clearDraftConversation: () => void;
  loadConversation: (messages: ChatMessage[], conversationId: string, title?: string) => void;
}

export const useChatStore = create<ChatState>((set, get) => ({
  messages: [],
  status: 'idle',
  error: null,
  conversationId: null,
  conversationTitle: null,
  draftConversation: null,
  selectedPersonaId: '',
  interviewStyle: 'interview_b2b',

  send: async (content, collectionId, personaId) => {
    const { messages, conversationId, status, interviewStyle } = get();
    if (status === 'streaming') return;

    cancelActiveStream();

    const ac = new AbortController();
    activeAbortController = ac;

    const userMsg: ChatMessage = {
      id: makeId(),
      role: 'user',
      content,
      timestamp: Date.now(),
    };

    const assistantId = makeId();
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
    };

    set({
      messages: [...messages, userMsg, assistantMsg],
      status: 'streaming',
      error: null,
      draftConversation: null,
    });

    try {
      const apiMessages: Message[] = [
        ...messages.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content },
      ];

      const res = await withRetry(
        (signal) =>
          apiClient.chat(
            {
              messages: apiMessages,
              collection_id: collectionId,
              conversationId: conversationId ?? undefined,
              personaId,
              styleId: interviewStyle,
            },
            (chunk: string) => {
              if (ac.signal.aborted) return;
              set((s) => ({
                messages: s.messages.map((m) =>
                  m.id === assistantId ? { ...m, content: m.content + chunk } : m,
                ),
              }));
            },
            signal,
          ),
        ac.signal,
      );

      if (ac.signal.aborted) return;

      const newConversationId = res.conversationId ?? conversationId;
      const nextTitle = res.title?.trim() || get().conversationTitle;
      set((s) => ({
        messages: s.messages.map((m) =>
          m.id === assistantId
            ? { ...m, citations: res.citations, usage: res.usage }
            : m,
        ),
        status: 'idle',
        conversationId: newConversationId,
        conversationTitle: nextTitle,
        selectedPersonaId: personaId ?? s.selectedPersonaId,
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
    });
  },

  setSelectedPersona: (id: string) => {
    cancelActiveStream();
    persistLastPersona(id);
    set({
      selectedPersonaId: id,
      messages: [],
      conversationId: null,
      conversationTitle: null,
      draftConversation: null,
    });
  },

  setSelectedPersonaSilent: (id: string) => {
    persistLastPersona(id);
    set({ selectedPersonaId: id, draftConversation: null });
  },

  setInterviewStyle: (style: InterviewStyle) => {
    set({ interviewStyle: style });
  },

  startDraftConversation: (personaId, style) => {
    cancelActiveStream();
    persistLastPersona(personaId);
    set({
      selectedPersonaId: personaId,
      interviewStyle: style,
      messages: [],
      status: 'idle',
      error: null,
      conversationId: null,
      conversationTitle: null,
      draftConversation: { personaId, style },
    });
  },

  clearDraftConversation: () => {
    set({ draftConversation: null });
  },

  loadConversation: (messages, conversationId, title) => {
    cancelActiveStream();
    set({
      messages,
      conversationId,
      conversationTitle: title ?? null,
      draftConversation: null,
      status: 'idle',
      error: null,
    });
  },
}));
