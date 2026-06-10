import type { InterviewStyle } from '@/lib/interview-style';
import { INTERVIEW_THEME, audienceBadge } from '@/lib/interview-style';
import { cn } from '@/lib/utils';

type Props = {
  style: InterviewStyle;
  className?: string;
  floating?: boolean;
  size?: 'sm' | 'lg';
};

const sizeClass = {
  sm: {
    floating: 'absolute -bottom-0.5 -right-0.5 z-10 h-4 w-4 text-[9px]',
    inline: 'h-5 w-5 text-[11px]',
  },
  lg: {
    floating: 'absolute bottom-0 right-0 z-10 h-10 w-10 text-[18px]',
    inline: 'h-10 w-10 text-[18px]',
  },
} as const;

export function PersonaAudienceBadge({ style, className, floating = true, size = 'sm' }: Props) {
  const label = audienceBadge(style);
  const theme = INTERVIEW_THEME[style];
  const placement = floating ? sizeClass[size].floating : sizeClass[size].inline;

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-full border-2 border-white font-bold text-white pointer-events-none z-20',
        placement,
        className,
      )}
      style={{ backgroundColor: theme.solid }}
      aria-label={label === 'B' ? 'toB' : 'toC'}
    >
      {label}
    </span>
  );
}
