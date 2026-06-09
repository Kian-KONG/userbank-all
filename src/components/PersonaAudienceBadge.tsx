import type { InterviewStyle } from '@/lib/interview-style';
import { INTERVIEW_THEME, audienceBadge } from '@/lib/interview-style';
import { cn } from '@/lib/utils';

type Props = {
  style: InterviewStyle;
  className?: string;
  floating?: boolean;
};

export function PersonaAudienceBadge({ style, className, floating = true }: Props) {
  const label = audienceBadge(style);
  const theme = INTERVIEW_THEME[style];

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-full border-2 border-white font-bold text-on-dark',
        floating
          ? 'absolute -bottom-0.5 -right-0.5 z-10 h-4 w-4 text-[9px]'
          : 'h-5 w-5 text-[11px]',
        className,
      )}
      style={{ backgroundColor: theme.solid }}
      aria-label={label === 'B' ? 'toB' : 'toC'}
    >
      {label}
    </span>
  );
}
