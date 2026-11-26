import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export interface SidebarState {
  collapsed: boolean;
}

function canUseStorage(): boolean {
  return typeof localStorage !== 'undefined'
    && typeof localStorage.getItem === 'function'
    && typeof localStorage.setItem === 'function';
}

function readStoredCollapsed(): boolean {
  if (!canUseStorage()) return false;
  return localStorage.getItem('sidebarCollapsed') === 'true';
}

export function persistSidebarCollapsed(collapsed: boolean): void {
  if (!canUseStorage()) return;
  localStorage.setItem('sidebarCollapsed', String(collapsed));
}

export const initialSidebarState: SidebarState = {
  collapsed: readStoredCollapsed(),
};

export const sidebarSlice = createSlice({
  name: 'sidebar',
  initialState: initialSidebarState,
  reducers: {
    toggleSidebar: (state) => {
      state.collapsed = !state.collapsed;
    },
    setSidebarCollapsed: (state, action: PayloadAction<boolean>) => {
      state.collapsed = action.payload;
    },
  },
});

export const { toggleSidebar, setSidebarCollapsed } = sidebarSlice.actions;
export const sidebarReducer = sidebarSlice.reducer;
