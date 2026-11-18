import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/app/api';
import { wrapQuery } from '@/app/query-compat';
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

/**
 * App-level singleton: hydrate the org list once (mounted by SessionAuthGuard)
 * instead of once per useOrgFeatures consumer. Consumers only read the cache;
 * a 300s staleness threshold replaces the per-mount forced refetch.
 */
export function useHydrateOrgList() {
  const sub = useAppSelector(selectProfile)?.sub ?? null;
  const dispatch = useAppDispatch();
  const { data } = api.useListUserOrganizationsQuery(sub ?? '', {
    skip: !sub,
    refetchOnMountOrArgChange: 300,
  });

  useEffect(() => {
    if (!data || !sub) return;
    const current = store.getState().auth.availableOrganizations;
    const next = applyFetchedOrgList(current, data);
    persistOrgList(sub, next);
    dispatch(organizationsSet(next));
  }, [data, dispatch, sub]);
}

export function useOrgFeatures() {
  const organizationId = useAppSelector(selectOrganizationId);
  const sub = useAppSelector(selectProfile)?.sub ?? null;
  const dispatch = useAppDispatch();

  const query = wrapQuery(api.useGetOrgFeaturesQuery(organizationId ?? '', {
    skip: !organizationId,
    refetchOnMountOrArgChange: 300,
  }));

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

/** True once the org allowlist is known (or there is no org to load). */
export function useChatModelsReady(): boolean {
  const organizationId = useAppSelector(selectOrganizationId);
  const { data } = useOrgFeatures();
  return !organizationId || Boolean(data);
}

export function useOrgUsersQuery() {
  const organizationId = useAppSelector(selectOrganizationId) ?? 'anonymous';
  return wrapQuery(api.useListOrgUsersQuery(organizationId));
}
