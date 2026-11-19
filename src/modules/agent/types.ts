import type { ChatCitation } from '../chat/context.js';

export interface ToolContext {
  groupId: string;
  question: string;
  /** Display name of the persona answering; lets tools resolve "you/your". */
  personaName?: string;
}

export interface ToolExecuteResult {
  ok: boolean;
  summary: string;
  detail: string;
  citations: ChatCitation[];
}

export interface AgentTool {
  name: string;
  description: string;
  execute(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolExecuteResult>;
}

export interface ToolEvent {
  type: 'start' | 'result';
  name: string;
  args?: Record<string, unknown>;
  ok?: boolean;
  summary?: string;
  citations?: ChatCitation[];
}

export type ToolDecision =
  | { action: 'tool'; name: string; args: Record<string, unknown> }
  | { action: 'final' };
