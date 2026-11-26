import { splitChatCitations } from '../lib/chat-citations';
import type { ChatMessage, ToolTrace } from '@/types/chat';

export type MessageUiPhase = 'wait' | 'compressing' | 'active' | 'thought';
export type BubblePushPhase = 'idle' | 'pushing' | 'done';

export interface MessageUiState {
  phase: MessageUiPhase;
  bubblePush: BubblePushPhase;
}

export interface MessagePresentation {
  isUser: boolean;
  hasContent: boolean;
  showBubble: boolean;
  showStatusRow: boolean;
  showThinking: boolean;
  showThought: boolean;
  thinkingBesideAvatar: boolean;
  thinkingVariant: 'wait' | 'active';
  statusCompressing: boolean;
  showWebRow: boolean;
  webRunning: boolean;
  webCount: number;
  webTrace?: ToolTrace;
  previewTitles: string[];
  otherTraces: ToolTrace[];
  showDetailPanel: boolean;
  useBubblePush: boolean;
  bubblePushOpen: boolean;
  bubblePushDone: boolean;
  streamDuration?: number;
  knowledge: ReturnType<typeof splitChatCitations>['knowledge'];
  web: ReturnType<typeof splitChatCitations>['web'];
}

function webTracesFor(message: ChatMessage): ToolTrace[] {
  return message.toolTraces?.filter((trace) => trace.name === 'web_search') ?? [];
}

function otherTracesFor(message: ChatMessage, isStreaming: boolean): ToolTrace[] {
  if (!isStreaming) return [];
  return message.toolTraces?.filter((trace) => trace.name !== 'web_search') ?? [];
}

export function createInitialMessageUi(): MessageUiState {
  return { phase: 'wait', bubblePush: 'idle' };
}

export function buildMessagePresentation(input: {
  message: ChatMessage;
  isStreamingMessage: boolean;
  ui?: MessageUiState;
  streamDuration?: number;
}): MessagePresentation {
  const { message, isStreamingMessage, ui, streamDuration } = input;
  const isUser = message.role === 'user';
  const hasContent = message.content.length > 0;
  const { knowledge, web } = splitChatCitations(message.citations ?? []);
  const webTraces = isUser ? [] : webTracesFor(message);
  const webTrace = webTraces[webTraces.length - 1];
  const webRunning = Boolean(isStreamingMessage && webTrace?.status === 'running');
  const webCount = web.length;
  const showWebRow = !isUser && (webRunning || webCount > 0);
  const otherTraces = isUser ? [] : otherTracesFor(message, isStreamingMessage);
  const phase = ui?.phase ?? (isStreamingMessage ? 'wait' : 'thought');
  const bubblePush = ui?.bubblePush ?? 'idle';
  const thinkingBesideAvatar = !isUser
    && isStreamingMessage
    && phase === 'wait'
    && !showWebRow
    && otherTraces.length === 0;
  const showThought = !isUser && phase === 'thought' && (streamDuration ?? 0) > 0;
  const showThinking = !isUser && isStreamingMessage && phase !== 'thought';
  const showStatusRow = showThinking || showThought;
  const showDetailPanel = !thinkingBesideAvatar && (showWebRow || otherTraces.length > 0);
  const previewTitles = isStreamingMessage && !webRunning
    ? web.slice(0, 3).map((citation) => citation.title)
    : [];

  return {
    isUser,
    hasContent,
    showBubble: isUser || hasContent || !isStreamingMessage,
    showStatusRow,
    showThinking,
    showThought,
    thinkingBesideAvatar,
    thinkingVariant: thinkingBesideAvatar ? 'wait' : 'active',
    statusCompressing: phase === 'compressing',
    showWebRow,
    webRunning,
    webCount,
    webTrace,
    previewTitles,
    otherTraces,
    showDetailPanel,
    useBubblePush: !isUser && isStreamingMessage,
    bubblePushOpen: bubblePush === 'pushing',
    bubblePushDone: bubblePush === 'done' || (hasContent && bubblePush !== 'pushing'),
    streamDuration,
    knowledge,
    web,
  };
}
