import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';
import { organizationDisplayName } from '@/features/auth/org-membership';
import { meClient } from '@/services/me-client';

export function useOrgFeatures() {
  const organizationId = useAppSelector(selectOrganizationId);

  return useQuery({
    queryKey: ['org-features', organizationId] as const,
    queryFn: () => meClient.getMe(),
    enabled: Boolean(organizationId),
    staleTime: 30 * 1000,
  });
}

export function useWorkspaceTitle(): string {
  const { t } = useTranslation();
  const organizationId = useAppSelector(selectOrganizationId);
  const { data } = useOrgFeatures();
  const orgName = organizationDisplayName(
    data?.orgName || data?.organizations?.find((item) => item.id === organizationId)?.name,
    organizationId,
  );
  return orgName
    ? t('app.workspace', { org: orgName })
    : t('app.workspaceBare');
}

export function useCanManageOrgKnowledge(): boolean {
  const { data } = useOrgFeatures();
  return data?.canManageOrgKnowledge ?? false;
}

export function useCanEditSystemPrompt(): boolean {
  const { data } = useOrgFeatures();
  return data?.canEditSystemPrompt ?? false;
}

export function useCanAccessChatModelLab(): boolean {
  const { data } = useOrgFeatures();
  return data?.canAccessChatModelLab ?? data?.canSwitchChatModel ?? false;
}

export function useCanResetOrgPasswords(): boolean {
  const { data } = useOrgFeatures();
  return data?.canResetOrgPasswords ?? false;
}

export function useAvailableChatModels(): readonly string[] {
  const { data } = useOrgFeatures();
  return data?.chatModels ?? [];
}
