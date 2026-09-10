import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { meClient } from '@/services/me-client';
import { useAuthStore } from '@/stores/auth';

export function useOrgFeatures() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const setOrganizationId = useAuthStore((state) => state.setOrganizationId);

  const query = useQuery({
    queryKey: ['org-features'] as const,
    queryFn: () => meClient.getMe(),
    enabled: isAuthenticated,
    staleTime: 30 * 1000,
  });

  useEffect(() => {
    if (query.data?.orgId) {
      setOrganizationId(query.data.orgId);
    }
  }, [query.data?.orgId, setOrganizationId]);

  return query;
}

export function useCanUploadFiles(): boolean {
  const { data } = useOrgFeatures();
  return data?.canUploadFiles ?? false;
}

export function useCanManageOrgKnowledge(): boolean {
  const { data } = useOrgFeatures();
  return data?.canManageOrgKnowledge ?? false;
}

/** Org profile `fileUpload` flag (informational; writes require knowledge writer role). */
export function useOrgFileUploadEnabled(): boolean {
  const { data } = useOrgFeatures();
  return data?.orgFileUploadEnabled ?? false;
}

export function useCanAccessKnowledgeLibrary(): boolean {
  const { data } = useOrgFeatures();
  return data?.canAccessKnowledgeLibrary ?? data?.features?.knowledgeLibrary ?? true;
}

export function useCanEditSystemPrompt(): boolean {
  const { data } = useOrgFeatures();
  return data?.canEditSystemPrompt ?? false;
}

export function useCanSwitchChatModel(): boolean {
  const { data } = useOrgFeatures();
  return data?.canAccessChatModelLab ?? data?.canSwitchChatModel ?? false;
}

export function useCanAccessChatModelLab(): boolean {
  return useCanSwitchChatModel();
}

export function useCanResetOrgPasswords(): boolean {
  const { data } = useOrgFeatures();
  return data?.canResetOrgPasswords ?? false;
}

export function useAvailableChatModels(): readonly string[] {
  const { data } = useOrgFeatures();
  return data?.chatModels ?? [];
}
