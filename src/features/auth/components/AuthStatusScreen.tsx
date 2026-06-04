import { AppLogo } from '@/components/AppLogo';
import { APP_NAME } from '@/constants';
import { BlockBar } from '@/features/chat/components/BlockBar';

interface Props {
  title?: string;
  message?: string;
  showLogo?: boolean;
  loading?: boolean;
  actionLabel?: string;
  onAction?: () => void;
}

export function AuthStatusScreen({
  title,
  message,
  showLogo = false,
  loading = false,
  actionLabel,
  onAction,
}: Props) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      {showLogo && <AppLogo className="h-16 w-16" />}
      {showLogo && <h1 className="text-xl font-bold">{APP_NAME}</h1>}
      {title && <h1 className="text-xl font-bold">{title}</h1>}
      {message && <p className="max-w-md text-sm text-muted-foreground">{message}</p>}
      {loading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>{message}</span>
          <BlockBar />
        </div>
      )}
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="rounded bg-primary px-6 py-3 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}