import type { ChatModelId } from '@/lib/chat-models';
import type { MeResponse } from '@/types/org';

export interface ChatLlmPayload {
  model: ChatModelId;
  llmApiUrl?: string;
  llmApiKey?: string;
}

export type ChatLlmResolution =
  | { kind: 'ready'; payload: ChatLlmPayload }
  /** Org features are still loading and a lab config exists: do not guess. */
  | { kind: 'pending' }
  | { kind: 'error'; message: string };

export const LAB_PERMISSION_PENDING_MESSAGE =
  'Organization settings are still loading. Please try sending again in a moment.';

export const LAB_KEY_REQUIRED_MESSAGE =
  'Model Lab has a custom API URL but no API key. Add a key in Model Lab settings, or reset the lab config.';

/**
 * Decide which LLM settings a chat send should use.
 *
 * - An enabled lab config wins as a whole (model + endpoint + key); the
 *   composer model must not silently override the lab model.
 * - A lab config with a custom URL but no key would be rejected by the API
 *   (HTTP 400), so surface an actionable error instead of sending it.
 * - While org features are unknown, a stored lab config must not be silently
 *   ignored: report `pending` so the caller can wait for the me query.
 * - Without a lab config the composer model applies, validated against the
 *   allowlist once it is known.
 */
export function resolveChatLlmPayload(input: {
  me: MeResponse | undefined;
  labPayload: ChatLlmPayload | undefined;
  composerModel: ChatModelId;
}): ChatLlmResolution {
  const { me, labPayload, composerModel } = input;
  if (!me) {
    return labPayload ? { kind: 'pending' } : { kind: 'ready', payload: { model: composerModel } };
  }
  const canAccessLab = me.canAccessChatModelLab || me.canSwitchChatModel;
  if (canAccessLab && labPayload) {
    if (labPayload.llmApiUrl && !labPayload.llmApiKey) {
      return { kind: 'error', message: LAB_KEY_REQUIRED_MESSAGE };
    }
    return { kind: 'ready', payload: labPayload };
  }
  return { kind: 'ready', payload: { model: composerModel } };
}