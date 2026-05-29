import { create } from 'zustand';

export interface AuthGroup {
  groupId: string;
  groupName: string;
  role: string;
}

interface AuthState {
  token: string | null;
  user: { id: string; email: string; name: string; role: string; activeGroupId: string | null } | null;
  groups: AuthGroup[];
  loading: boolean;
  error: string | null;
  initAuth: () => Promise<void>;
  switchGroup: (groupId: string) => Promise<void>;
  createGroup: (name: string) => Promise<void>;
  joinGroup: (groupId: string) => Promise<void>;
  setToken: (token: string | null) => void;
}

async function api(path: string, init?: RequestInit) {
  const state = useAuthStore.getState();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (state.token) headers['Authorization'] = `Bearer ${state.token}`;

  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { ...headers, ...((init?.headers as Record<string, string>) ?? {}) },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text);
  }
  return res.json();
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  user: null,
  groups: [],
  loading: false,
  error: null,

  setToken: (token) => set({ token }),

  initAuth: async () => {
    set({ loading: true, error: null });
    try {
      const data = await api('/auth/me');
      set({ token: data.token, user: data.user, groups: data.groups, loading: false });
    } catch (e) {
      set({ error: (e as Error).message, loading: false });
    }
  },

  switchGroup: async (groupId: string) => {
    set({ loading: true });
    try {
      const data = await api('/auth/active-group', {
        method: 'PUT',
        body: JSON.stringify({ groupId }),
      });
      set({ token: data.token, user: { ...useAuthStore.getState().user!, activeGroupId: data.activeGroupId }, loading: false });
    } catch (e) {
      set({ error: (e as Error).message, loading: false });
    }
  },

  createGroup: async (name: string) => {
    set({ loading: true });
    try {
      const data = await api('/groups', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      set({
        token: data.token,
        user: { ...useAuthStore.getState().user!, activeGroupId: data.activeGroupId },
        groups: data.groups,
        loading: false,
      });
    } catch (e) {
      set({ error: (e as Error).message, loading: false });
    }
  },

  joinGroup: async (groupId: string) => {
    set({ loading: true });
    try {
      const data = await api('/groups/join', {
        method: 'POST',
        body: JSON.stringify({ groupId }),
      });
      set({ groups: data.groups, token: data.token, loading: false });
    } catch (e) {
      set({ error: (e as Error).message, loading: false });
    }
  },
}));

export function getAuthToken(): string | null {
  return useAuthStore.getState().token;
}
