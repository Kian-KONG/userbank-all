import { useTranslation } from 'react-i18next';
import { PersonaPoolCard } from '@/features/persona/components/PersonaPoolCard';
import type { Persona } from '@/types/persona';

interface Props {
  personas: Persona[];
  onSelect: (id: string) => void;
}

export function ChatPersonaPicker({ personas, onSelect }: Props) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 lg:px-12 py-10 overflow-y-auto scrollbar-none">
      <div className="w-full max-w-2xl text-center">
        <h2 className="text-xl font-bold text-foreground">{t('chat.pickPersona.title')}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t('chat.pickPersona.subtitle')}</p>
      </div>

      {personas.length > 0 ? (
        <div className="mt-8 grid w-full max-w-3xl gap-4 grid-cols-2 sm:grid-cols-3">
          {personas.map((persona) => (
            <PersonaPoolCard key={persona.id} persona={persona} onClick={() => onSelect(persona.id)} />
          ))}
        </div>
      ) : (
        <p className="mt-8 text-sm text-muted-foreground">{t('persona.pool.emptyDesc')}</p>
      )}
    </div>
  );
}
