import { useTranslation } from 'react-i18next';
import type { Persona } from '@/types/persona';
import { PersonaAvatar } from '@/components/PersonaAvatar';

interface Props {
  persona: Persona;
  label: string;
  onClick: () => void;
}

export function NorthStarCard({ persona, label, onClick }: Props) {
  const { t } = useTranslation();
  const detail = persona.description || persona.traits?.identity;

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-[328px] w-[264px] shrink-0 flex-col rounded-[10px] bg-[#f9f9f9] p-4 text-left transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-center gap-3">
        <PersonaAvatar persona={persona} size="northStar" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-foreground">{persona.name}</h3>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{label}</p>
        </div>
      </div>

      {detail && (
        <p className="mt-4 flex-1 text-xs leading-relaxed text-muted-foreground/80 line-clamp-[10]">
          {detail}
        </p>
      )}
      {!detail && <div className="mt-4 flex-1" />}

      <span className="mt-2 w-full text-center text-sm font-medium text-link">
        {t('persona.pool.startChat')}
      </span>
    </button>
  );
}
