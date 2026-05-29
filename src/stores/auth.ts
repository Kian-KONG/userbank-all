import { create } from 'zustand';

interface AuthState {
  token: string | null;
  isAuthenticated: boolean;
  signOutFn: (() => void) | null;
  setToken: (token: string | null) => void;
  setSignOutFn: (fn: (() => void) | null) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: null,
  isAuthenticated: false,
  signOutFn: null,
  setToken: (token) => set({ token, isAuthenticated: !!token }),
  setSignOutFn: (fn) => set({ signOutFn: fn }),
  logout: () => {
    const fn = get().signOutFn;
    if (fn) fn();
    set({ token: null, isAuthenticated: false, signOutFn: null });
  },
}));

export function getAuthToken(): string | null {
  return useAuthStore.getState().token;
}
