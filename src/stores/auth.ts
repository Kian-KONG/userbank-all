import { create } from 'zustand';

interface AuthState {
  token: string | null;
  organizationId: string | null;
  isAuthenticated: boolean;
  signOutFn: (() => void) | null;
  setSession: (token: string | null, organizationId?: string | null) => void;
  setSignOutFn: (fn: (() => void) | null) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: null,
  organizationId: null,
  isAuthenticated: false,
  signOutFn: null,
  setSession: (token, organizationId = null) => set({
    token,
    organizationId: token ? organizationId : null,
    isAuthenticated: !!token,
  }),
  setSignOutFn: (fn) => set({ signOutFn: fn }),
  logout: () => {
    const fn = get().signOutFn;
    if (fn) fn();
    set({ token: null, organizationId: null, isAuthenticated: false, signOutFn: null });
  },
}));

export function getAuthToken(): string | null {
  return useAuthStore.getState().token;
}

export function getOrganizationId(): string | null {
  return useAuthStore.getState().organizationId;
}
