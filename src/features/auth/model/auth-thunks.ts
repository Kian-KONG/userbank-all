import { createAsyncThunk } from '@reduxjs/toolkit';
import { API_ENDPOINTS, getApiBaseUrl } from '@/constants';
import { acquireApiAccessToken } from '@/features/auth/acquire-api-token';
import { clearLogtoSignInSession, logtoConfig } from '@/features/auth/logto-config';
import { authGateway } from './logto-gateway';
import { profileFromClaims } from './profile';
import { isApiTokenExpiring } from './token-expiry';
import {
  apiTokenHydrateFailed,
  apiTokenHydrateStarted,
  apiTokenHydrateSucceeded,
  logoutStarted,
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
        return custom.token;
      }

      const result = await acquireApiAccessToken(gateway.getAccessToken, gateway.getIdTokenClaims);
      if (!result.ok) {
        dispatch(apiTokenHydrateFailed(result.reason));
        return null;
      }
      dispatch(apiTokenHydrateSucceeded({
        token: result.token,
        organizationId: result.organizationId,
      }));
      return result.token;
    };

    if (hydrateInFlight) {
      return hydrateInFlight;
    }
    hydrateInFlight = run().finally(() => {
      hydrateInFlight = null;
    });
    return hydrateInFlight;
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
      dispatch(profileSet(profileFromClaims(claims)));
    } catch {
      dispatch(profileSet(null));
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
