import { createAsyncThunk } from '@reduxjs/toolkit';
import { API_ENDPOINTS, getApiBaseUrl } from '@/constants';
import { acquireApiAccessToken } from '@/features/auth/acquire-api-token';
import { clearLogtoSignInSession, logtoConfig, organizationBinding } from '@/features/auth/logto-config';
import { extractOrgMemberships, mergeOrganizationOptions } from '@/features/auth/org-membership';
import { readPersistedOrgList } from '@/features/auth/org-list-storage';
import { persistSelectedOrganization } from '@/features/auth/selected-org-storage';
import { queryClient } from '@/lib/query-client';
import { USER_ORG_LIST_QUERY_ROOT } from '@/lib/query-keys';
import { chatReset } from '@/features/chat/model/chat-slice';
import { authGateway } from './logto-gateway';
import { profileFromClaims } from './profile';
import { isApiTokenExpiring } from './token-expiry';
import {
  apiTokenHydrateFailed,
  apiTokenHydrateStarted,
  apiTokenHydrateSucceeded,
  logoutStarted,
  organizationsSet,
  profileSet,
} from './auth-slice';
import type { AuthState } from './types';

function readAuth(getState: () => unknown): AuthState {
  return (getState() as { auth: AuthState }).auth;
}

let hydrateInFlight: Promise<string | null> | null = null;

async function revokeBackendToken(token: string): Promise<void> {
  try {
    await fetch(`${getApiBaseUrl()}${API_ENDPOINTS.AUTH_SIGNOUT}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // best-effort
  }
}

export const hydrateApiToken = createAsyncThunk<string | null, { force: boolean }>(
  'auth/hydrateApiToken',
  async ({ force }, { getState, dispatch }) => {
    const run = async (): Promise<string | null> => {
      const current = readAuth(getState);
      if (!force && current.apiToken && !isApiTokenExpiring(current.apiToken)) {
        return current.apiToken;
      }

      const gateway = authGateway.current;
      if (!gateway) {
        return current.apiToken;
      }

      dispatch(apiTokenHydrateStarted());
      if (gateway.acquireApiToken) {
        const custom = await gateway.acquireApiToken(force);
        if (!custom) {
          dispatch(apiTokenHydrateFailed('token-unavailable'));
          return null;
        }
        dispatch(apiTokenHydrateSucceeded(custom));
        persistResolvedOrganization(readAuth(getState).profile?.sub, custom.organizationId);
        return custom.token;
      }

      const result = await acquireApiAccessToken(
        gateway.getAccessToken,
        gateway.getIdTokenClaims,
        readAuth(getState).availableOrganizations,
      );
      if (!result.ok) {
        dispatch(apiTokenHydrateFailed(result.reason));
        return null;
      }
      dispatch(apiTokenHydrateSucceeded({
        token: result.token,
        organizationId: result.organizationId,
      }));
      persistResolvedOrganization(readAuth(getState).profile?.sub, result.organizationId);
      return result.token;
    };

    if (!force && hydrateInFlight) {
      return hydrateInFlight;
    }
    if (force && hydrateInFlight) {
      try {
        await hydrateInFlight;
      } catch {
        // previous hydrate failed; still attempt force
      }
    }

    const pending = run();
    hydrateInFlight = pending;
    try {
      return await pending;
    } finally {
      if (hydrateInFlight === pending) {
        hydrateInFlight = null;
      }
    }
  },
);

export const loadProfile = createAsyncThunk(
  'auth/loadProfile',
  async (_, { dispatch }) => {
    const gateway = authGateway.current;
    if (!gateway) {
      return;
    }
    try {
      const claims = await gateway.getIdTokenClaims();
      const profile = profileFromClaims(claims);
      dispatch(profileSet(profile));
      dispatch(organizationsSet(mergeOrganizationOptions(
        extractOrgMemberships(claims),
        readPersistedOrgList(profile.sub),
        null,
        null,
      )));
    } catch {
      dispatch(profileSet(null));
      dispatch(organizationsSet([]));
    }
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
    queryClient.removeQueries({
      predicate: (query) => query.queryKey[0] !== USER_ORG_LIST_QUERY_ROOT,
    });
    void queryClient.invalidateQueries({ queryKey: [USER_ORG_LIST_QUERY_ROOT] });

    try {
      const token = await dispatch(hydrateApiToken({ force: true })).unwrap();
      if (!token) {
        if (previousOrgId) {
          persistSelectedOrganization(sub, previousOrgId);
        }
        return false;
      }
      return true;
    } catch {
      if (previousOrgId) {
        persistSelectedOrganization(sub, previousOrgId);
      }
      return false;
    }
  },
);

export const logout = createAsyncThunk(
  'auth/logout',
  async (_, { getState, dispatch }) => {
    const token = readAuth(getState).apiToken;
    dispatch(logoutStarted());
    if (token) {
      void revokeBackendToken(token);
    }
    clearLogtoSignInSession(logtoConfig.appId);
    await authGateway.current?.endSession();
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
