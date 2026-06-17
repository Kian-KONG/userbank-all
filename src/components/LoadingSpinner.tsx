import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';

export function LoadingSpinner() {
  const { t } = useTranslation();
  return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label={t('common.loading')} />;
}
