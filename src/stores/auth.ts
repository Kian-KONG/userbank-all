import { store } from '@/app/store';
import { useAppSelector } from '@/app/hooks';
import {
  organizationIdSet,
  profileSet,
  sessionApplied,
  signedIn,
  signingOutReset,
} from '@/features/auth/model/auth-slice';
import { logout } from '@/features/auth/model/auth-thunks';
import type { UserProfile } from '@/features/auth/model/types';

export type { UserProfile };

const actions = {
  setSession: (token: string | null, organizationId?: string | null) => {
    store.dispatch(sessionApplied({ token, organizationId: organizationId ?? null }));
  },
  markSignedIn: () => {
    store.dispatch(signedIn());
  },
  setOrganizationId: (organizationId: string | null) => {
    store.dispatch(organizationIdSet(organizationId));
  },
  setProfile: (profile: UserProfile | null) => {
    store.dispatch(profileSet(profile));
  },
  setSignOutFn: (_fn: (() => void) | null) => {
    // Sign-out is bound through authGateway.endSession, not a store function.
  },
  resetSigningOut: () => {
    store.dispatch(signingOutReset());
  },
  logout: () => {
    void store.dispatch(logout());
  },
};

export interface AuthStoreSnapshot {
  token: string | null;
  organizationId: string | null;
  isAuthenticated: boolean;
  isSigningOut: boolean;
  profile: UserProfile | null;
  signOutFn: null;
  setSession: typeof actions.setSession;
  markSignedIn: typeof actions.markSignedIn;
  setOrganizationId: typeof actions.setOrganizationId;
  setProfile: typeof actions.setProfile;
  setSignOutFn: typeof actions.setSignOutFn;
  resetSigningOut: typeof actions.resetSigningOut;
  logout: typeof actions.logout;
}

function snapshot(): AuthStoreSnapshot {
  const auth = store.getState().auth;
  return {
    token: auth.apiToken,
    organizationId: auth.organizationId,
    isAuthenticated: auth.logtoPhase === 'authenticated' || auth.sessionPhase === 'active',
    isSigningOut: auth.sessionPhase === 'signing-out',
    profile: auth.profile,
    signOutFn: null,
    ...actions,
  };
}

function useAuthStoreImpl(selector?: (state: AuthStoreSnapshot) => unknown): unknown {
  return useAppSelector((root) => {
    const current: AuthStoreSnapshot = {
      token: root.auth.apiToken,
      organizationId: root.auth.organizationId,
      isAuthenticated: root.auth.logtoPhase === 'authenticated' || root.auth.sessionPhase === 'active',
      isSigningOut: root.auth.sessionPhase === 'signing-out',
      profile: root.auth.profile,
      signOutFn: null,
      ...actions,
    };
    return selector ? selector(current) : current;
  });
}

export const useAuthStore = Object.assign(useAuthStoreImpl, { getState: snapshot }) as {
  (): AuthStoreSnapshot;
  <T>(selector: (state: AuthStoreSnapshot) => T): T;
  getState(): AuthStoreSnapshot;
};

export function getAuthToken(): string | null {
  return store.getState().auth.apiToken;
}

export function getOrganizationId(): string | null {
  return store.getState().auth.organizationId;
}
