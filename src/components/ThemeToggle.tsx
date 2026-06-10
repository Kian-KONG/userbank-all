import { Sun, Moon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useThemeStore } from '@/stores/theme';

export function ThemeToggle() {
  const { t } = useTranslation();
  const { colorMode, toggleColorMode } = useThemeStore();
  const isDark = colorMode === 'dark';

  return (
    <button
      type="button"
      onClick={toggleColorMode}
      className="h-9 w-9 inline-flex items-center justify-center rounded-[8px] border border-border bg-background text-muted-foreground hover:text-foreground transition-colors"
      aria-label={isDark ? t('settings.themeLight') : t('settings.themeDark')}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
