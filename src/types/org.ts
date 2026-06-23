export interface MeResponse {
  orgId: string;
  canUploadFiles: boolean;
  canEditSystemPrompt: boolean;
  canSwitchChatModel: boolean;
  chatModels: string[];
}
