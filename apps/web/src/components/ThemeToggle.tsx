import { Sun, Moon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { selectColorMode } from '@/features/theme/model/theme-selectors';
import { toggleColorMode } from '@/features/theme/model/theme-slice';

export function ThemeToggle() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colorMode = useAppSelector(selectColorMode);
  const isDark = colorMode === 'dark';

  return (
    <button
      type="button"
      onClick={() => dispatch(toggleColorMode())}
      className="h-9 w-9 inline-flex items-center justify-center rounded-[8px] border border-border bg-background text-muted-foreground hover:text-foreground transition-colors"
      aria-label={isDark ? t('settings.themeLight') : t('settings.themeDark')}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
