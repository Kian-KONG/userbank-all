import type { ReactNode } from 'react';
import { AppLogo } from '@/components/AppLogo';
import { BrandLoader } from '@/components/BrandLoader';
import { Button } from '@/components/ui/button';
import { APP_NAME } from '@/constants';
import { cn } from '@/lib/utils';

interface Props {
  title?: string;
  message?: string;
  showLogo?: boolean;
  loading?: boolean;
  actionLabel?: string;
  onAction?: () => void;
  children?: ReactNode;
}

export function AuthStatusScreen({
  title,
  message,
  showLogo = false,
  loading = false,
  actionLabel,
  onAction,
  children,
}: Props) {
  const brandVisible = showLogo || loading;
  const hasPanel = Boolean(children || title || (message && !loading) || (actionLabel && onAction));

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-background px-4 py-10 text-foreground">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,hsl(var(--primary)_/_0.14),transparent_58%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_80%_100%,hsl(var(--primary)_/_0.08),transparent_42%)]"
      />

      <div className="relative z-10 flex w-full max-w-[420px] flex-col items-center">
        {brandVisible && (
          <div className={cn('flex flex-col items-center', hasPanel && !loading ? 'mb-8' : 'mb-6')}>
            {loading ? (
              <BrandLoader />
            ) : (
              <AppLogo className="h-14 w-14" />
            )}
            <h1 className="mt-4 text-[1.75rem] font-semibold tracking-tight">{APP_NAME}</h1>
          </div>
        )}

        {loading ? (
          message && (
            <p className="max-w-sm text-center text-sm text-muted-foreground">{message}</p>
          )
        ) : hasPanel ? (
          <div className="w-full rounded-[20px] bg-card p-7">
            {title && (
              <h2 className="text-center text-lg font-semibold tracking-tight">{title}</h2>
            )}
            {message && (
              <p className={cn('text-center text-sm text-muted-foreground', title && 'mt-2')}>
                {message}
              </p>
            )}
            {children && (
              <div className={cn((title || message) && 'mt-6')}>{children}</div>
            )}
            {actionLabel && onAction && (
              <Button
                type="button"
                onClick={onAction}
                className="mt-6 h-11 w-full rounded-[10px] text-sm"
              >
                {actionLabel}
              </Button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
