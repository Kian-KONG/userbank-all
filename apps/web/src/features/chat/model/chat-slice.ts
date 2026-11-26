import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { InterviewStyle } from '@/lib/interview-style';
import type { ChatMessage, ChatStatus, Citation, RagEvidence, ToolTrace, Usage } from '@/types/chat';
import { createInitialMessageUi, type MessageUiState } from './chat-message-ui';

export interface DraftConversation {
  personaIds: string[];
  style: InterviewStyle;
}

/** Sources panel shown in the right sidebar, replacing the persona info. */
export interface SourcePreviewState {
  citations: Citation[];
  activeKey: string;
  evidence?: RagEvidence;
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
  streamStartedAt: number | null;
  messageUi: Record<string, MessageUiState>;
  streamDurations: Record<string, number>;
  sourcePreview: SourcePreviewState | null;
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
  streamStartedAt: null,
  messageUi: {},
  streamDurations: {},
  sourcePreview: null,
};

function citationKey(citation: Citation): string {
  return citation.url?.trim() || citation.id;
}

export function mergeCitations(existing: Citation[] | undefined, incoming: Citation[]): Citation[] {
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
  streamStartedAt: null as number | null,
  messageUi: {} as Record<string, MessageUiState>,
  streamDurations: {} as Record<string, number>,
  sourcePreview: null as SourcePreviewState | null,
};

function clearStreamingUi(state: ChatState) {
  state.streamingPersonaId = null;
  state.streamingMessageIds = [];
  state.streamStartedAt = null;
}

function beginMessageCompress(state: ChatState, messageId: string) {
  const ui = state.messageUi[messageId];
  if (!ui || ui.phase !== 'wait') return;
  state.messageUi[messageId] = { phase: 'compressing', bubblePush: 'pushing' };
}

function finalizeStreamingUi(state: ChatState) {
  const elapsed = state.streamStartedAt
    ? (Date.now() - state.streamStartedAt) / 1000
    : 0;
  for (const messageId of state.streamingMessageIds) {
    if (elapsed > 0) {
      state.streamDurations[messageId] = elapsed;
    }
    const ui = state.messageUi[messageId];
    if (ui) {
      state.messageUi[messageId] = { phase: 'thought', bubblePush: 'done' };
    }
  }
  clearStreamingUi(state);
}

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
      clearStreamingUi(state);
      state.messageUi = {};
      state.streamDurations = {};
      state.sourcePreview = null;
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
      state.streamingPersonaId = action.payload.streamingPersonaId;
      state.streamingMessageIds = action.payload.assistantMsgs.map((m) => m.id);
      state.streamStartedAt = Date.now();
      for (const assistantMsg of action.payload.assistantMsgs) {
        state.messageUi[assistantMsg.id] = createInitialMessageUi();
      }
    },
    chatStreamPersona: (state, action: PayloadAction<string>) => {
      state.streamingPersonaId = action.payload;
    },
    chatStreamAppend: (
      state,
      action: PayloadAction<{ targetId: string; chunk: string }>,
    ) => {
      const message = state.messages.find((m) => m.id === action.payload.targetId);
      if (!message) return;
      const hadContent = message.content.length > 0;
      message.content += action.payload.chunk;
      if (!hadContent && message.content.length > 0) {
        beginMessageCompress(state, action.payload.targetId);
      }
    },
    chatStreamResetContent: (state, action: PayloadAction<string>) => {
      const message = state.messages.find((m) => m.id === action.payload);
      if (!message) return;
      message.content = '';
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
      const streamedIds = new Set(state.streamingMessageIds);
      for (const message of state.messages) {
        if (!streamedIds.has(message.id) || message.role !== 'assistant') {
          continue;
        }
        const result = message.personaId ? action.payload.results[message.personaId] : undefined;
        const incoming = result && result.citations.length > 0
          ? result.citations
          : action.payload.fallbackCitations;
        // Merge instead of overwrite so web citations collected while streaming
        // (tool results) survive; keep the current value when nothing new arrives.
        if (incoming && incoming.length > 0) {
          message.citations = mergeCitations(message.citations, incoming);
        }
        message.evidence = result?.evidence ?? action.payload.fallbackEvidence ?? message.evidence;
        message.usage = result && result.usage.total_tokens > 0
          ? result.usage
          : action.payload.fallbackUsage;
      }
      state.status = 'idle';
      state.conversationId = action.payload.conversationId;
      state.conversationTitle = action.payload.title;
      if (action.payload.selectedPersonaIds.length > 0) {
        state.selectedPersonaIds = action.payload.selectedPersonaIds;
      }
      state.draftConversation = null;
      finalizeStreamingUi(state);
    },
    chatStreamFailed: (state, action: PayloadAction<string>) => {
      state.status = 'error';
      state.error = action.payload;
      const streamedIds = new Set(state.streamingMessageIds);
      // Drop assistant placeholders that never received content so they do not
      // render as empty bubbles or leak empty turns into the next request.
      state.messages = state.messages.filter((message) => !(
        streamedIds.has(message.id)
        && message.role === 'assistant'
        && message.content.trim().length === 0
      ));
      for (const messageId of state.streamingMessageIds) {
        const ui = state.messageUi[messageId];
        if (!ui) continue;
        if (!state.messages.some((message) => message.id === messageId)) {
          delete state.messageUi[messageId];
          continue;
        }
        // Finalize the UI so partial answers stop showing the wait/thinking phase.
        state.messageUi[messageId] = { phase: 'thought', bubblePush: 'done' };
      }
      clearStreamingUi(state);
    },
    messagePushSettled: (state, action: PayloadAction<string>) => {
      const ui = state.messageUi[action.payload];
      if (!ui || ui.phase !== 'compressing') return;
      state.messageUi[action.payload] = { phase: 'active', bubblePush: 'done' };
    },
    openSourcePreview: (state, action: PayloadAction<SourcePreviewState>) => {
      state.sourcePreview = action.payload;
    },
    selectSourcePreview: (state, action: PayloadAction<string>) => {
      if (state.sourcePreview) state.sourcePreview.activeKey = action.payload;
    },
    closeSourcePreview: (state) => {
      state.sourcePreview = null;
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
  chatStreamResetContent,
  chatStreamMeta,
  chatStreamTool,
  chatStreamSucceeded,
  chatStreamFailed,
  messagePushSettled,
  openSourcePreview,
  selectSourcePreview,
  closeSourcePreview,
} = chatSlice.actions;

export const chatReducer = chatSlice.reducer;

export function setSelectedPersona(id: string) {
  return setSelectedPersonaIds([id]);
}
