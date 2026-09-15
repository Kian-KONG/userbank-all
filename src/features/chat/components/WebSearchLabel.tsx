import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

interface Props {
  status: 'running' | 'done';
  count?: number;
}

export function WebSearchLabel({ status, count }: Props) {
  const { t } = useTranslation();

  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className="relative inline-flex h-4 w-4 items-center justify-center">
        {status === 'running' ? (
          <>
            <span className="absolute inset-0 rounded-full bg-current/15 animate-ping" />
            <span className="absolute inset-0 rounded-full border border-dashed border-current/50 animate-spin" />
          </>
        ) : null}
        <Globe className={cn('relative h-3.5 w-3.5', status === 'running' && 'opacity-90')} />
      </span>
      {t('chat.tools.webSearch')}
      {status === 'done' && count != null && count > 0 && (
        <span className="font-normal tabular-nums">· {count}</span>
      )}
    </span>
  );
}
