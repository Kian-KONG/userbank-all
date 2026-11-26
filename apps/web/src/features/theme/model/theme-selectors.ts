import type { RootState } from '@/app/store';

export const selectColorMode = (root: RootState) => root.theme.colorMode;
export const selectDesignTheme = (root: RootState) => root.theme.designTheme;
export const selectIsDark = (root: RootState) => root.theme.colorMode === 'dark';
