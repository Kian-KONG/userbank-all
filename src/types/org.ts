export interface MeResponse {
  orgId: string;
  canUploadFiles: boolean;
  canEditSystemPrompt: boolean;
  canAccessChatModelLab: boolean;
  canSwitchChatModel: boolean;
  chatModels: string[];
  defaultLlmApiUrl: string;
}
