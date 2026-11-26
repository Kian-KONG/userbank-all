import { useTranslation } from 'react-i18next';
import { AppLogo } from '@/components/AppLogo';
import { cn } from '@/lib/utils';

interface Props {
  size?: 'sm' | 'lg';
  className?: string;
  label?: string;
}

export function BrandLoader({ size = 'lg', className, label }: Props) {
  const { t } = useTranslation();
  const statusLabel = label ?? t('common.loading');

  if (size === 'sm') {
    return (
      <span
        role="status"
        aria-label={statusLabel}
        className={cn('relative inline-flex h-4 w-4', className)}
      >
        <span className="absolute inset-0 rounded-full border-2 border-current/20" />
        <span className="absolute inset-0 animate-brand-orbit rounded-full border-2 border-transparent border-t-current" />
      </span>
    );
  }

  return (
    <div
      role="status"
      aria-label={statusLabel}
      className={cn('flex flex-col items-center gap-5', className)}
    >
      <div className="relative flex h-[4.5rem] w-[4.5rem] items-center justify-center">
        <span className="absolute inset-0 rounded-full bg-primary/8" />
        <span className="absolute inset-[-5px] rounded-full border border-primary/15" />
        <span className="absolute inset-[-10px] animate-brand-orbit rounded-full border-2 border-transparent border-t-primary border-r-primary/35" />
        <AppLogo className="relative h-9 w-9 animate-brand-pulse" />
      </div>
    </div>
  );
}
