import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export type ColorMode = 'light' | 'dark';
export type DesignTheme = 'concrete' | 'bosch';

export interface ThemeState {
  colorMode: ColorMode;
  designTheme: DesignTheme;
}

const canUseDom = typeof window !== 'undefined' && typeof document !== 'undefined';

export function getSystemColorMode(): ColorMode {
  if (!canUseDom || typeof window.matchMedia !== 'function') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function hasUserColorChoice(): boolean {
  if (!canUseDom || typeof localStorage?.getItem !== 'function') return false;
  const stored = localStorage.getItem('colorMode');
  return stored === 'dark' || stored === 'light';
}

export function readStoredColorMode(): ColorMode {
  if (hasUserColorChoice()) {
    return localStorage.getItem('colorMode') as ColorMode;
  }
  return getSystemColorMode();
}

export function readStoredDesignTheme(): DesignTheme {
  if (!canUseDom || typeof localStorage?.getItem !== 'function') return 'concrete';
  const stored = localStorage.getItem('designTheme');
  if (stored === 'bosch' || stored === 'concrete') return stored;
  return 'concrete';
}

export function applyThemeToDom(colorMode: ColorMode, designTheme: DesignTheme): void {
  if (!canUseDom) return;
  const root = document.documentElement;
  root.classList.toggle('dark', colorMode === 'dark');
  root.setAttribute('data-theme', designTheme);
}

export function persistTheme(colorMode: ColorMode, designTheme: DesignTheme): void {
  applyThemeToDom(colorMode, designTheme);
  if (!canUseDom || typeof localStorage?.setItem !== 'function') return;
  localStorage.setItem('colorMode', colorMode);
  localStorage.setItem('designTheme', designTheme);
}

const initialColorMode = readStoredColorMode();
const initialDesignTheme = readStoredDesignTheme();
applyThemeToDom(initialColorMode, initialDesignTheme);

export const initialThemeState: ThemeState = {
  colorMode: initialColorMode,
  designTheme: initialDesignTheme,
};

export const themeSlice = createSlice({
  name: 'theme',
  initialState: initialThemeState,
  reducers: {
    toggleColorMode: (state) => {
      state.colorMode = state.colorMode === 'light' ? 'dark' : 'light';
    },
    setDesignTheme: (state, action: PayloadAction<DesignTheme>) => {
      state.designTheme = action.payload;
    },
    systemColorModeChanged: (state, action: PayloadAction<ColorMode>) => {
      if (hasUserColorChoice()) {
        return;
      }
      state.colorMode = action.payload;
    },
  },
});

export const { toggleColorMode, setDesignTheme, systemColorModeChanged } = themeSlice.actions;
export const themeReducer = themeSlice.reducer;
