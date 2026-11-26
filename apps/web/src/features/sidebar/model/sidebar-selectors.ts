import type { RootState } from '@/app/store';

export const selectSidebarCollapsed = (root: RootState) => root.sidebar.collapsed;
