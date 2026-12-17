import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PERSONA_CARD_CLASS } from '@/features/persona/lib/persona-card-class';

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
      className={`${PERSONA_CARD_CLASS} items-center justify-center text-foreground/70 hover:text-foreground`}
    >
      <Plus className="h-10 w-10" strokeWidth={1.5} />
    </button>
  );
}
