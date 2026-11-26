import { createAsyncThunk } from '@reduxjs/toolkit';
import { authClient } from '@/features/auth/auth-client';
import { configuredOrganizationId, organizationBinding } from '@/features/auth/auth-config';
import { persistSelectedOrganization, readSelectedOrganization } from '@/features/auth/selected-org-storage';
import { api } from '@/app/api';
import { chatReset } from '@/features/chat/model/chat-slice';
import { meClient } from '@/services/me-client';
import { profileFromClaims } from './profile';
import {
  apiTokenHydrateFailed,
  apiTokenHydrateStarted,
  apiTokenHydrateSucceeded,
  logoutStarted,
  organizationsSet,
  profileSet,
} from './auth-slice';
import type { AuthState, OrgMembership } from './types';

const SESSION_TOKEN = 'cookie';

function readAuth(getState: () => unknown): AuthState {
  return (getState() as { auth: AuthState }).auth;
}

function profileFromUser(user: { id?: string | null; name?: string | null; email?: string | null; image?: string | null }) {
  return profileFromClaims({
    sub: user.id,
    name: user.name,
    email: user.email,
    picture: user.image,
  });
}

async function listMemberships(): Promise<OrgMembership[]> {
  const organizations = await authClient.organization.list();
  const orgList = Array.isArray(organizations.data) ? organizations.data : [];
  return orgList.map((org) => ({
    id: org.id,
    name: typeof org.name === 'string' ? org.name : null,
  }));
}

function pickOrganizationId(
  memberships: OrgMembership[],
  activeOrganizationId: string | null | undefined,
  sub: string | null,
): string | null {
  if (configuredOrganizationId) {
    return memberships.some((org) => org.id === configuredOrganizationId)
      ? configuredOrganizationId
      : memberships[0]?.id ?? null;
  }
  const persisted = readSelectedOrganization(sub);
  if (persisted && memberships.some((org) => org.id === persisted)) {
    return persisted;
  }
  if (activeOrganizationId && memberships.some((org) => org.id === activeOrganizationId)) {
    return activeOrganizationId;
  }
  return memberships[0]?.id ?? null;
}

let hydrateInflight: Promise<string | null> | null = null;

export const hydrateApiToken = createAsyncThunk<string | null, { force: boolean }>(
  'auth/hydrateApiToken',
  async ({ force }, { getState, dispatch }) => {
    const existing = readAuth(getState);
    if (!force && existing.apiTokenPhase === 'ready' && existing.apiToken && existing.organizationId) {
      return existing.apiToken;
    }
    if (hydrateInflight) {
      return hydrateInflight;
    }

    hydrateInflight = (async () => {
      try {
        if (readAuth(getState).apiTokenPhase !== 'ready') {
          dispatch(apiTokenHydrateStarted());
        }
        const current = await authClient.getSession();
        const user = current.data?.user;
        if (!user) {
          dispatch(apiTokenHydrateFailed('token-unavailable'));
          return null;
        }

        const memberships = await listMemberships();
        dispatch(organizationsSet(memberships));
        const organizationId = pickOrganizationId(
          memberships,
          current.data?.session.activeOrganizationId,
          user.id ?? null,
        );
        if (!organizationId) {
          dispatch(apiTokenHydrateFailed('missing-organization'));
          return null;
        }

        if (current.data?.session.activeOrganizationId !== organizationId) {
          await authClient.organization.setActive({ organizationId }).catch(() => undefined);
        }

        dispatch(apiTokenHydrateSucceeded({ token: SESSION_TOKEN, organizationId }));
        persistResolvedOrganization(user.id, organizationId);
        return SESSION_TOKEN;
      } finally {
        hydrateInflight = null;
      }
    })();

    return hydrateInflight;
  },
);

export const loadProfile = createAsyncThunk(
  'auth/loadProfile',
  async (_, { dispatch }) => {
    const current = await authClient.getSession();
    const user = current.data?.user;
    if (!user) {
      dispatch(profileSet(null));
      dispatch(organizationsSet([]));
      return;
    }
    dispatch(profileSet(profileFromUser(user)));
    dispatch(organizationsSet(await listMemberships()));
  },
);

export const switchOrganization = createAsyncThunk<boolean, string>(
  'auth/switchOrganization',
  async (orgId, { getState, dispatch }) => {
    const auth = readAuth(getState);
    if (organizationBinding === 'env') {
      return false;
    }
    if (!orgId || orgId === auth.organizationId) {
      return false;
    }

    const previousOrgId = auth.organizationId;
    const sub = auth.profile?.sub;
    persistSelectedOrganization(sub, orgId);
    dispatch(chatReset());
    if (sub) {
      void dispatch(api.endpoints.listUserOrganizations.initiate(sub, { forceRefetch: true }));
    }

    try {
      const result = await authClient.organization.setActive({ organizationId: orgId });
      if (result.error) {
        if (previousOrgId) persistSelectedOrganization(sub, previousOrgId);
        return false;
      }
      dispatch(apiTokenHydrateSucceeded({ token: SESSION_TOKEN, organizationId: orgId }));
      return true;
    } catch {
      if (previousOrgId) persistSelectedOrganization(sub, previousOrgId);
      return false;
    }
  },
);

async function uploadAvatarWithRetry(file: File): Promise<{ avatar: string }> {
  try {
    return await meClient.uploadAvatar(file);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 400));
    return meClient.uploadAvatar(file);
  }
}

export const updateProfileAvatar = createAsyncThunk<string, File>(
  'auth/updateProfileAvatar',
  async (file, { dispatch, getState }) => {
    const { avatar } = await uploadAvatarWithRetry(file);
    const updated = await authClient.updateUser({ image: avatar }).catch(() => null);
    if (updated && updated.error) {
      await authClient.updateUser({ image: avatar }).catch(() => undefined);
    }
    const profile = readAuth(getState).profile;
    if (profile) {
      dispatch(profileSet({ ...profile, picture: avatar }));
    } else {
      await dispatch(loadProfile());
    }
    return avatar;
  },
);

export const logout = createAsyncThunk(
  'auth/logout',
  async (_, { dispatch }) => {
    dispatch(logoutStarted());
    await authClient.signOut().catch(() => undefined);
  },
);

function persistResolvedOrganization(
  sub: string | null | undefined,
  organizationId: string | null | undefined,
): void {
  if (organizationBinding === 'env' || !organizationId) {
    return;
  }
  persistSelectedOrganization(sub, organizationId);
}
