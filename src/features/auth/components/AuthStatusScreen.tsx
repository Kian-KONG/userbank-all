import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AppLogo } from '@/components/AppLogo';
import { APP_NAME, APP_WATERMARK_SRC } from '@/constants';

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

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center gap-6 overflow-hidden bg-background px-4 text-center text-foreground">
      {/* Website logo watermark background, kept subtle and on-brand */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-center bg-no-repeat opacity-[0.04]"
        style={{
          backgroundImage: `url(${APP_WATERMARK_SRC})`,
          backgroundSize: 'min(60vw, 460px)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center gap-5">
        {brandVisible && (
          <div className="flex flex-col items-center gap-3">
            <AppLogo className="h-16 w-16" />
            <h1 className="text-xl font-bold tracking-tight">{APP_NAME}</h1>
          </div>
        )}

        {title && <h1 className="text-xl font-bold">{title}</h1>}

        {loading ? (
          <div className="flex flex-col items-center gap-3">
            <AuthSpinner />
            {message && <p className="max-w-md text-sm text-muted-foreground">{message}</p>}
          </div>
        ) : (
          message && <p className="max-w-md text-sm text-muted-foreground">{message}</p>
        )}

        {children}

        {actionLabel && onAction && (
          <button
            onClick={onAction}
            className="mt-1 rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground shadow-sm transition hover:opacity-90"
          >
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}

function AuthSpinner() {
  const { t } = useTranslation();
  return (
    <span role="status" aria-label={t('common.loading')} className="relative inline-flex h-10 w-10">
      <span className="absolute inset-0 rounded-full border-2 border-primary/20" />
      <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-primary" />
    </span>
  );
}