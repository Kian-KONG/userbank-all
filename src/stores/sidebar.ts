import { create } from 'zustand';

interface SidebarState {
  collapsed: boolean;
  toggle: () => void;
  setCollapsed: (collapsed: boolean) => void;
}

function getInitialCollapsed(): boolean {
  const stored = localStorage.getItem('sidebarCollapsed');
  return stored === 'true';
}

function applyCollapsed(collapsed: boolean) {
  localStorage.setItem('sidebarCollapsed', String(collapsed));
}

const initialCollapsed = getInitialCollapsed();

export const useSidebarStore = create<SidebarState>((set) => ({
  collapsed: initialCollapsed,
  toggle: () =>
    set((state) => {
      const next = !state.collapsed;
      applyCollapsed(next);
      return { collapsed: next };
    }),
  setCollapsed: (collapsed) => {
    applyCollapsed(collapsed);
    set({ collapsed });
  },
}));
