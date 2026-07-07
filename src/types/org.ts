export interface OrgFeatures {
  knowledgeLibrary: boolean;
}

export interface MeResponse {
  orgId: string;
  canUploadFiles: boolean;
  /** Raw org open-upload flag (ignores writer allowlist). */
  orgFileUploadEnabled?: boolean;
  /** User is on the org knowledgeWriters allowlist. */
  canManageOrgKnowledge?: boolean;
  canAccessKnowledgeLibrary?: boolean;
  /** @deprecated Prefer `canAccessKnowledgeLibrary`; kept for older clients. */
  features?: OrgFeatures;
  canEditSystemPrompt: boolean;
  canAccessChatModelLab: boolean;
  canSwitchChatModel: boolean;
  chatModels: string[];
  defaultLlmApiUrl: string;
}
