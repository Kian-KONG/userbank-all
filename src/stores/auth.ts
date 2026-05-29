import { create } from 'zustand';

interface AuthGroup {
  groupId: string;
  groupName: string;
}

interface AuthState {
  token: string | null;
  user: { id: string; email: string; name: string; role: string; groupId: string | null } | null;
  group: AuthGroup | null;
  loading: boolean;
  error: string | null;
  initAuth: () => Promise<void>;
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
  group: null,
  loading: false,
  error: null,

  setToken: (token) => set({ token }),

  initAuth: async () => {
    set({ loading: true, error: null });
    try {
      const data = await api('/auth/me');
      set({ token: data.token, user: data.user, group: data.group, loading: false });
    } catch (e) {
      set({ error: (e as Error).message, loading: false });
    }
  },
}));

export function getAuthToken(): string | null {
  return useAuthStore.getState().token;
}
