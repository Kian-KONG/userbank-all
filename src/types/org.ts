export interface OrgFeatures {
  knowledgeLibrary: boolean;
}

export interface MeResponse {
  orgId: string;
  /** Human-readable org label from seed manifest or Logto, e.g. "HC APAC". */
  orgName?: string | null;
  /** Logto memberships with display names when Management API is available. */
  organizations?: Array<{ id: string; name: string | null }>;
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
  canResetOrgPasswords?: boolean;
  chatModels: string[];
  defaultLlmApiUrl: string;
}
