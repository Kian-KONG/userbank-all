import { create } from 'zustand';

type ColorMode = 'light' | 'dark';
type DesignTheme = 'concrete' | 'bosch';

interface ThemeState {
  colorMode: ColorMode;
  designTheme: DesignTheme;
  toggleColorMode: () => void;
  setDesignTheme: (theme: DesignTheme) => void;
}

function getInitialColorMode(): ColorMode {
  const stored = localStorage.getItem('colorMode');
  if (stored === 'dark' || stored === 'light') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getInitialDesignTheme(): DesignTheme {
  const stored = localStorage.getItem('designTheme');
  if (stored === 'bosch' || stored === 'concrete') return stored;
  return 'concrete';
}

function applyTheme(colorMode: ColorMode, designTheme: DesignTheme) {
  const root = document.documentElement;
  root.classList.toggle('dark', colorMode === 'dark' && designTheme === 'bosch');
  root.setAttribute('data-theme', designTheme);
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
