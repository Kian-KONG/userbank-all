import { useTranslation } from 'react-i18next';
import type { Persona } from '@/types/persona';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { cn } from '@/lib/utils';

interface Props {
  persona: Persona;
  onClick: () => void;
}

export function PersonaPoolCard({ persona, onClick }: Props) {
  const { t } = useTranslation();
  return (
    <button
      onClick={onClick}
      className={cn(
        'group relative flex flex-col items-center p-5 rounded-[10px] transition-all duration-300',
        'bg-card hover:border-primary/30',
        'hover:-translate-y-1',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      )}
    >
      <div className="mb-3 transition-transform duration-300 group-hover:scale-110">
        <PersonaAvatar persona={persona} size="md" />
      </div>

      <h3 className="text-sm font-semibold text-foreground truncate max-w-full">
        {persona.name}
      </h3>

      {persona.description && (
        <p className="mt-1 text-xs text-muted-foreground line-clamp-2 text-center">
          {persona.description}
        </p>
      )}

      <span className="mt-3 text-xs font-medium text-link opacity-0 group-hover:opacity-100 transition-opacity duration-200">
        {t('landing.recent.continue')}
      </span>
    </button>
  );
}
