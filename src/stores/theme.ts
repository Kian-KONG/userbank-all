import { create } from 'zustand';

type ColorMode = 'light' | 'dark';
type DesignTheme = 'concrete' | 'bosch';

interface ThemeState {
  colorMode: ColorMode;
  designTheme: DesignTheme;
  toggleColorMode: () => void;
  setDesignTheme: (theme: DesignTheme) => void;
}

function getSystemColorMode(): ColorMode {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function hasUserColorChoice(): boolean {
  const stored = localStorage.getItem('colorMode');
  return stored === 'dark' || stored === 'light';
}

function getInitialColorMode(): ColorMode {
  if (hasUserColorChoice()) {
    return localStorage.getItem('colorMode') as ColorMode;
  }
  return getSystemColorMode();
}

function getInitialDesignTheme(): DesignTheme {
  const stored = localStorage.getItem('designTheme');
  if (stored === 'bosch' || stored === 'concrete') return stored;
  return 'concrete';
}

function applyThemeToDom(colorMode: ColorMode, designTheme: DesignTheme) {
  const root = document.documentElement;
  root.classList.toggle('dark', colorMode === 'dark');
  root.setAttribute('data-theme', designTheme);
}

function applyTheme(colorMode: ColorMode, designTheme: DesignTheme) {
  applyThemeToDom(colorMode, designTheme);
  localStorage.setItem('colorMode', colorMode);
  localStorage.setItem('designTheme', designTheme);
}

const initialColorMode = getInitialColorMode();
const initialDesignTheme = getInitialDesignTheme();
applyTheme(initialColorMode, initialDesignTheme);

export const useThemeStore = create<ThemeState>((set) => ({
  colorMode: initialColorMode,
  designTheme: initialDesignTheme,
  toggleColorMode: () =>
    set((state) => {
      const next = state.colorMode === 'light' ? 'dark' : 'light';
      applyTheme(next, state.designTheme);
      return { colorMode: next };
    }),
  setDesignTheme: (designTheme) =>
    set((state) => {
      applyTheme(state.colorMode, designTheme);
      return { designTheme };
    }),
}));

// Follow OS color-scheme changes only when the user hasn't picked one.
// As soon as the user toggles, applyTheme writes to localStorage and this
// check becomes false, so system changes stop overriding the user's choice.
if (!hasUserColorChoice()) {
  const mql = window.matchMedia('(prefers-color-scheme: dark)');
  mql.addEventListener('change', (event) => {
    const next: ColorMode = event.matches ? 'dark' : 'light';
    applyThemeToDom(next, useThemeStore.getState().designTheme);
    useThemeStore.setState({ colorMode: next });
  });
}
