import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { InterviewStyle } from '@/lib/interview-style';
import type { ChatMessage, ChatStatus, Citation, RagEvidence, ToolTrace, Usage } from '@/types/chat';

export interface DraftConversation {
  personaIds: string[];
  style: InterviewStyle;
}

export interface ChatState {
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
}

export const initialChatState: ChatState = {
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
};

function citationKey(citation: Citation): string {
  return citation.url?.trim() || citation.id;
}

function mergeCitations(existing: Citation[] | undefined, incoming: Citation[]): Citation[] {
  const merged = [...(existing ?? [])];
  const seen = new Set(merged.map(citationKey));
  for (const citation of incoming) {
    const key = citationKey(citation);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(citation);
  }
  return merged;
}

const clearedSession = {
  messages: [] as ChatMessage[],
  status: 'idle' as const,
  error: null as string | null,
  conversationId: null as string | null,
  conversationTitle: null as string | null,
  draftConversation: null as DraftConversation | null,
  streamingPersonaId: null as string | null,
  streamingMessageIds: [] as string[],
};

export const chatSlice = createSlice({
  name: 'chat',
  initialState: initialChatState,
  reducers: {
    chatReset: () => initialChatState,
    clearMessages: (state) => {
      Object.assign(state, clearedSession);
    },
    setSelectedPersonaIds: (state, action: PayloadAction<string[]>) => {
      Object.assign(state, clearedSession);
      state.selectedPersonaIds = action.payload;
    },
    setSelectedPersonaIdsSilent: (state, action: PayloadAction<string[]>) => {
      state.selectedPersonaIds = action.payload;
    },
    setSelectedPersonaSilent: (state, action: PayloadAction<string>) => {
      state.selectedPersonaIds = [action.payload];
      state.draftConversation = null;
    },
    setInterviewStyle: (state, action: PayloadAction<InterviewStyle>) => {
      state.interviewStyle = action.payload;
    },
    startDraftConversation: (
      state,
      action: PayloadAction<{ personaIds: string[]; style: InterviewStyle }>,
    ) => {
      Object.assign(state, clearedSession);
      state.selectedPersonaIds = action.payload.personaIds;
      state.interviewStyle = action.payload.style;
      state.draftConversation = {
        personaIds: action.payload.personaIds,
        style: action.payload.style,
      };
    },
    clearDraftConversation: (state) => {
      state.draftConversation = null;
    },
    loadConversation: (
      state,
      action: PayloadAction<{
        messages: ChatMessage[];
        conversationId: string;
        title?: string;
        personaIds?: string[];
      }>,
    ) => {
      state.messages = action.payload.messages;
      state.conversationId = action.payload.conversationId;
      state.conversationTitle = action.payload.title ?? null;
      state.draftConversation = null;
      state.status = 'idle';
      state.error = null;
      state.streamingPersonaId = null;
      state.streamingMessageIds = [];
      if (action.payload.personaIds && action.payload.personaIds.length > 0) {
        state.selectedPersonaIds = action.payload.personaIds;
      }
    },
    chatStreamStarted: (
      state,
      action: PayloadAction<{
        userMsg: ChatMessage;
        assistantMsgs: ChatMessage[];
        streamingPersonaId: string | null;
      }>,
    ) => {
      state.messages = [
        ...state.messages,
        action.payload.userMsg,
        ...action.payload.assistantMsgs,
      ];
      state.status = 'streaming';
      state.error = null;
      state.draftConversation = null;
      state.streamingPersonaId = action.payload.streamingPersonaId;
      state.streamingMessageIds = action.payload.assistantMsgs.map((m) => m.id);
    },
    chatStreamPersona: (state, action: PayloadAction<string>) => {
      state.streamingPersonaId = action.payload;
    },
    chatStreamAppend: (
      state,
      action: PayloadAction<{ targetId: string; chunk: string }>,
    ) => {
      const message = state.messages.find((m) => m.id === action.payload.targetId);
      if (message) {
        message.content += action.payload.chunk;
      }
    },
    chatStreamMeta: (
      state,
      action: PayloadAction<{
        targetId: string;
        citations?: Citation[];
        evidence?: RagEvidence;
      }>,
    ) => {
      const message = state.messages.find((m) => m.id === action.payload.targetId);
      if (!message) {
        return;
      }
      if (action.payload.citations && action.payload.citations.length > 0) {
        message.citations = action.payload.citations;
      }
      if (action.payload.evidence) {
        message.evidence = action.payload.evidence;
      }
    },
    chatStreamTool: (
      state,
      action: PayloadAction<{ targetId: string; trace: ToolTrace }>,
    ) => {
      const message = state.messages.find((m) => m.id === action.payload.targetId);
      if (!message) {
        return;
      }
      const traces = message.toolTraces ?? [];
      if (action.payload.trace.status === 'error') {
        message.toolTraces = traces.filter(
          (trace) => !(trace.name === action.payload.trace.name && trace.status === 'running'),
        );
        return;
      }
      const runningIndex = traces.findIndex(
        (trace) => trace.name === action.payload.trace.name && trace.status === 'running',
      );
      if (runningIndex >= 0) {
        const previous = traces[runningIndex];
        traces[runningIndex] = {
          ...previous,
          ...action.payload.trace,
          query: action.payload.trace.query ?? previous.query,
          citations: action.payload.trace.citations ?? previous.citations,
        };
        message.toolTraces = traces;
      } else {
        message.toolTraces = [...traces, action.payload.trace];
      }
      if (action.payload.trace.citations && action.payload.trace.citations.length > 0) {
        message.citations = mergeCitations(message.citations, action.payload.trace.citations);
      }
    },
    chatStreamSucceeded: (
      state,
      action: PayloadAction<{
        conversationId: string | null;
        title: string | null;
        selectedPersonaIds: string[];
        results: Record<string, {
          citations: Citation[];
          evidence?: RagEvidence;
          usage: Usage;
        }>;
        fallbackCitations: Citation[];
        fallbackEvidence?: RagEvidence;
        fallbackUsage: Usage;
      }>,
    ) => {
      for (const message of state.messages) {
        if (message.role !== 'assistant' || !message.personaId) {
          continue;
        }
        const result = action.payload.results[message.personaId];
        if (!result) {
          continue;
        }
        message.citations = result.citations.length > 0
          ? result.citations
          : action.payload.fallbackCitations;
        message.evidence = result.evidence ?? action.payload.fallbackEvidence ?? message.evidence;
        message.usage = result.usage.total_tokens > 0
          ? result.usage
          : action.payload.fallbackUsage;
      }
      state.status = 'idle';
      state.conversationId = action.payload.conversationId;
      state.conversationTitle = action.payload.title;
      if (action.payload.selectedPersonaIds.length > 0) {
        state.selectedPersonaIds = action.payload.selectedPersonaIds;
      }
      state.streamingPersonaId = null;
      state.streamingMessageIds = [];
    },
    chatStreamFailed: (state, action: PayloadAction<string>) => {
      state.status = 'error';
      state.error = action.payload;
      state.streamingPersonaId = null;
      state.streamingMessageIds = [];
    },
  },
});

export const {
  chatReset,
  clearMessages,
  setSelectedPersonaIds,
  setSelectedPersonaIdsSilent,
  setSelectedPersonaSilent,
  setInterviewStyle,
  startDraftConversation,
  clearDraftConversation,
  loadConversation,
  chatStreamStarted,
  chatStreamPersona,
  chatStreamAppend,
  chatStreamMeta,
  chatStreamTool,
  chatStreamSucceeded,
  chatStreamFailed,
} = chatSlice.actions;

export const chatReducer = chatSlice.reducer;

export function setSelectedPersona(id: string) {
  return setSelectedPersonaIds([id]);
}
