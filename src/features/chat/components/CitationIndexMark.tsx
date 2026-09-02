import { cn } from '@/lib/utils';

interface Props {
  index: number;
  label: string;
  active?: boolean;
  variant?: 'inline' | 'chip';
  onClick?: () => void;
}

export function CitationIndexMark({
  index,
  label,
  active = false,
  variant = 'chip',
  onClick,
}: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-medium tabular-nums',
        'transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        variant === 'inline'
          ? 'mx-0.5 h-4 min-w-4 translate-y-[-0.08em] px-1 align-super text-[10px] leading-none'
          : 'h-[18px] min-w-[18px] px-1 text-[10px] leading-none',
        active
          ? 'bg-primary text-primary-foreground'
          : 'bg-muted text-muted-foreground hover:bg-muted/80',
      )}
    >
      {index}
    </button>
  );
}
