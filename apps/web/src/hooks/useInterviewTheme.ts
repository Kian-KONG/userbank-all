import { useAppSelector } from '@/app/hooks';
import { selectIsDark } from '@/features/theme/model/theme-selectors';
import { INTERVIEW_THEME, interviewThemeBg, type InterviewStyle } from '@/lib/interview-style';

/**
 * Returns theme tokens for the given interview style, with `bg` resolved
 * for the current color mode (light → soft, dark → softDark).
 */
export function useInterviewTheme(style: InterviewStyle) {
  const isDark = useAppSelector(selectIsDark);
  const theme = INTERVIEW_THEME[style];
  return {
    solid: theme.solid,
    border: theme.border,
    soft16: theme.soft16,
    bg: interviewThemeBg(style, isDark),
  };
}
