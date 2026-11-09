import type { AgentTool } from './types.js';

const tools = new Map<string, AgentTool>();

export function registerTool(tool: AgentTool): void {
  if (tools.has(tool.name)) {
    throw new Error(`Tool "${tool.name}" is already registered`);
  }
  tools.set(tool.name, tool);
}

export function getTool(name: string): AgentTool | undefined {
  return tools.get(name);
}

export function listTools(): AgentTool[] {
  return [...tools.values()];
}
