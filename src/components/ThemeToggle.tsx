import { Sun, Moon } from 'lucide-react';
import { useThemeStore } from '@/stores/theme';

export function ThemeToggle() {
  const { colorMode, toggleColorMode } = useThemeStore();

  return (
    <button
      onClick={toggleColorMode}
      className="h-8 w-8 inline-flex items-center justify-center text-muted-foreground hover:text-primary transition-colors"
      aria-label={colorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      {colorMode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
