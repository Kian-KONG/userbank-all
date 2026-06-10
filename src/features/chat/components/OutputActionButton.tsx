import type { CSSProperties, ReactNode } from 'react';
import { ChevronRight, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  icon: ReactNode;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  loading?: boolean;
  backgroundColor: string;
  className?: string;
  style?: CSSProperties;
}

export function OutputActionButton({
  icon,
  label,
  onClick,
  disabled = false,
  loading = false,
  backgroundColor,
  className,
  style,
}: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      className={cn(
        'flex w-full items-center gap-3 rounded-[10px] px-4 py-3 text-left transition-opacity',
        'disabled:cursor-not-allowed disabled:opacity-50',
        !disabled && !loading && 'hover:opacity-90',
        className,
      )}
      style={{ backgroundColor, ...style }}
    >
      <span className="flex h-5 w-5 shrink-0 items-center justify-center text-foreground">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      </span>
      <span className="flex-1 text-sm font-medium text-foreground">{label}</span>
      <ChevronRight className="h-4 w-4 shrink-0 text-foreground/70" aria-hidden />
    </button>
  );
}
