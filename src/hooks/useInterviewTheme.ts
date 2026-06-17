import { useThemeStore } from '@/stores/theme';
import { INTERVIEW_THEME, interviewThemeBg, type InterviewStyle } from '@/lib/interview-style';

/**
 * Returns theme tokens for the given interview style, with `bg` resolved
 * for the current color mode (light → soft, dark → softDark).
 */
export function useInterviewTheme(style: InterviewStyle) {
  const isDark = useThemeStore((s) => s.colorMode === 'dark');
  const theme = INTERVIEW_THEME[style];
  return {
    solid: theme.solid,
    border: theme.border,
    soft16: theme.soft16,
    bg: interviewThemeBg(style, isDark),
  };
}
