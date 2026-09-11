import { createListenerMiddleware, isAnyOf } from '@reduxjs/toolkit';
import {
  applyThemeToDom,
  getSystemColorMode,
  hasUserColorChoice,
  persistTheme,
  setDesignTheme,
  systemColorModeChanged,
  toggleColorMode,
  type ColorMode,
  type ThemeState,
} from './theme-slice';

type ThemeRoot = { theme: ThemeState };

export const themeListener = createListenerMiddleware();

themeListener.startListening({
  matcher: isAnyOf(toggleColorMode, setDesignTheme),
  effect: (_action, listenerApi) => {
    const { colorMode, designTheme } = (listenerApi.getState() as ThemeRoot).theme;
    persistTheme(colorMode, designTheme);
  },
});

themeListener.startListening({
  actionCreator: systemColorModeChanged,
  effect: (_action, listenerApi) => {
    const { colorMode, designTheme } = (listenerApi.getState() as ThemeRoot).theme;
    applyThemeToDom(colorMode, designTheme);
  },
});

export function startThemeSystemSync(dispatch: (action: { payload: ColorMode; type: string }) => void): void {
  if (typeof window === 'undefined' || hasUserColorChoice()) {
    return;
  }
  const mql = window.matchMedia('(prefers-color-scheme: dark)');
  mql.addEventListener('change', (event) => {
    dispatch(systemColorModeChanged(event.matches ? 'dark' : getSystemColorMode()));
  });
}
