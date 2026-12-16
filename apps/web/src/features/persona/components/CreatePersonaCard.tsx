import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

interface Props {
  onClick: () => void;
}

export function CreatePersonaCard({ onClick }: Props) {
  const { t } = useTranslation();

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t('persona.pool.new')}
      className={cn(
        'flex h-[328px] w-[264px] shrink-0 flex-col items-center justify-center rounded-[10px] border border-border bg-muted text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      )}
    >
      <Plus className="h-10 w-10" strokeWidth={1.5} />
    </button>
  );
}
