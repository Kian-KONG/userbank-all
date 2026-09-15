import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { store } from '@/app/store';
import {
  selectAvailableOrganizations,
  selectOrganizationId,
  selectProfile,
} from '@/features/auth/model/auth-selectors';
import { organizationsSet } from '@/features/auth/model/auth-slice';
import { applyFetchedOrgList, mergeOrganizationOptions, organizationDisplayName } from '@/features/auth/org-membership';
import { persistOrgList, readPersistedOrgList } from '@/features/auth/org-list-storage';
import { userOrgListQueryKey } from '@/lib/query-keys';
import { meClient } from '@/services/me-client';

function useHydrateOrgList() {
  const sub = useAppSelector(selectProfile)?.sub ?? null;
  const dispatch = useAppDispatch();

  useQuery({
    queryKey: userOrgListQueryKey(sub),
    queryFn: async () => {
      const list = await meClient.listOrganizations();
      const current = store.getState().auth.availableOrganizations;
      const next = applyFetchedOrgList(current, list);
      persistOrgList(sub, next);
      dispatch(organizationsSet(next));
      return list;
    },
    enabled: Boolean(sub),
    staleTime: 30_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
}

export function useOrgFeatures() {
  useHydrateOrgList();
  const organizationId = useAppSelector(selectOrganizationId);
  const sub = useAppSelector(selectProfile)?.sub ?? null;
  const dispatch = useAppDispatch();

  const query = useQuery({
    queryKey: ['org-features', organizationId] as const,
    queryFn: () => meClient.getMe(),
    enabled: Boolean(organizationId),
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    const data = query.data;
    if (!data?.orgId) return;
    const current = store.getState().auth.availableOrganizations;
    const merged = mergeOrganizationOptions(current, [], data.orgId, data.orgName);
    if (JSON.stringify(merged) !== JSON.stringify(current)) {
      dispatch(organizationsSet(merged));
    }
    if (readPersistedOrgList(sub).length > 0) {
      persistOrgList(sub, merged);
    }
  }, [dispatch, query.data, sub]);

  return query;
}

export function useWorkspaceTitle(): string {
  const { t } = useTranslation();
  const organizationId = useAppSelector(selectOrganizationId);
  const memberships = useAppSelector(selectAvailableOrganizations);
  const { data } = useOrgFeatures();
  const orgName = organizationDisplayName(
    memberships.find((item) => item.id === organizationId)?.name
      || (data?.orgId === organizationId ? data.orgName : null),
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