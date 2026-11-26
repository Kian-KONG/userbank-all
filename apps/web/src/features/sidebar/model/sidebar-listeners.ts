import { createListenerMiddleware, isAnyOf } from '@reduxjs/toolkit';
import {
  persistSidebarCollapsed,
  setSidebarCollapsed,
  toggleSidebar,
  type SidebarState,
} from './sidebar-slice';

type SidebarRoot = { sidebar: SidebarState };

export const sidebarListener = createListenerMiddleware();

sidebarListener.startListening({
  matcher: isAnyOf(toggleSidebar, setSidebarCollapsed),
  effect: (_action, listenerApi) => {
    persistSidebarCollapsed((listenerApi.getState() as SidebarRoot).sidebar.collapsed);
  },
});
