import { create } from 'zustand';
import { API_ENDPOINTS, getApiBaseUrl } from '@/constants';
import { clearLogtoSignInSession, logtoConfig } from '@/features/auth/logto-config';
import { runSignOutFn } from './run-sign-out-fn';

export interface UserProfile {
  sub: string | null;
  name: string | null;
  username: string | null;
  email: string | null;
  picture: string | null;
}

interface AuthState {
  token: string | null;
  organizationId: string | null;
  isAuthenticated: boolean;
  isSigningOut: boolean;
  profile: UserProfile | null;
  signOutFn: (() => void) | null;
  setSession: (token: string | null, organizationId?: string | null) => void;
  setProfile: (profile: UserProfile | null) => void;
  setSignOutFn: (fn: (() => void) | null) => void;
  resetSigningOut: () => void;
  logout: () => void;
}

async function revokeBackendToken(token: string): Promise<void> {
  try {
    await fetch(`${getApiBaseUrl()}${API_ENDPOINTS.AUTH_SIGNOUT}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // best-effort: network errors should not block local logout
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: null,
  organizationId: null,
  isAuthenticated: false,
  isSigningOut: false,
  profile: null,
  signOutFn: null,
  setSession: (token, organizationId = null) => set({
    token,
    organizationId: token ? organizationId : null,
    isAuthenticated: !!token,
    ...(token ? { isSigningOut: false } : { profile: null }),
  }),
  setProfile: (profile) => set({ profile }),
  setSignOutFn: (fn) => set({ signOutFn: fn }),
  resetSigningOut: () => set({ isSigningOut: false }),
  logout: () => {
    const { token, signOutFn } = get();
    set({
      token: null,
      organizationId: null,
      isAuthenticated: false,
      isSigningOut: true,
      profile: null,
      signOutFn: null,
    });
    if (token) {
      void revokeBackendToken(token);
    }
    clearLogtoSignInSession(logtoConfig.appId);
    runSignOutFn(signOutFn);
  },
}));

export function getAuthToken(): string | null {
  return useAuthStore.getState().token;
}

export function getOrganizationId(): string | null {
  return useAuthStore.getState().organizationId;
}
