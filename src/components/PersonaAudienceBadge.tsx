import type { InterviewStyle } from '@/lib/interview-style';
import { INTERVIEW_THEME, audienceBadge } from '@/lib/interview-style';
import { cn } from '@/lib/utils';

type Props = {
  style: InterviewStyle;
  className?: string;
};

export function PersonaAudienceBadge({ style, className }: Props) {
  const label = audienceBadge(style);
  const theme = INTERVIEW_THEME[style];

  return (
    <span
      className={cn(
        'absolute -bottom-0.5 -right-0.5 z-10 h-4 w-4 rounded-full border-2 border-white text-[9px] font-bold inline-flex items-center justify-center text-on-dark',
        className,
      )}
      style={{ backgroundColor: theme.solid }}
      aria-label={label === 'B' ? 'toB' : 'toC'}
    >
      {label}
    </span>
  );
}
