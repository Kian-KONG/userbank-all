import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Pencil, LayoutGrid } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { PersonaSelector } from './PersonaSelector';
import { ROUTES } from '@/constants';
import type { Persona } from '@/types/persona';

interface Props {
  persona: Persona;
  personas: Persona[];
  onPersonaChange: (id: string) => void;
}

export function PersonaPanel({ persona, personas, onPersonaChange }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const traits = persona.traits;

  return (
    <div className="w-72 shrink-0 border-r border-border bg-card/60 backdrop-blur-sm flex flex-col h-full">
      <div className="flex-1 overflow-y-auto scrollbar-none">
        <div className="p-5 flex flex-col items-center">
          <PersonaAvatar persona={persona} size="md" />

          <div className="flex items-center justify-center gap-1.5">
            <h2 className="text-lg font-bold truncate">{persona.name}</h2>
            <button
              onClick={() => navigate(ROUTES.PERSONA)}
              className="h-6 w-6 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0"
              aria-label={t('persona.pool.back')}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => navigate(`/persona/edit/${persona.id}`)}
              className="h-6 w-6 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>
          {persona.description && (
            <p className="text-sm text-muted-foreground text-center mt-1">{persona.description}</p>
          )}
        </div>

        {traits && (
          <div className="px-5 pb-5 space-y-3">
            {traits.identity && (
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">{t('persona.traits.identity')}</p>
                <p className="text-sm">{traits.identity}</p>
              </div>
            )}
            {traits.expertise && traits.expertise.length > 0 && (
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">{t('persona.traits.expertise')}</p>
                <div className="flex flex-wrap gap-1">
                  {traits.expertise.map((e) => (
                    <Badge key={e} variant="secondary" className="text-xs">{e}</Badge>
                  ))}
                </div>
              </div>
            )}
            {traits.preferences && traits.preferences.length > 0 && (
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">{t('persona.traits.preferences')}</p>
                <div className="flex flex-wrap gap-1">
                  {traits.preferences.map((p) => (
                    <Badge key={p} variant="secondary" className="text-xs">{p}</Badge>
                  ))}
                </div>
              </div>
            )}
            {traits.goals && traits.goals.length > 0 && (
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">{t('persona.traits.goals')}</p>
                <div className="flex flex-wrap gap-1">
                  {traits.goals.map((g) => (
                    <Badge key={g} variant="secondary" className="text-xs">{g}</Badge>
                  ))}
                </div>
              </div>
            )}
            {traits.style && (
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">{t('persona.traits.style')}</p>
                <p className="text-sm">{traits.style}</p>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 p-4 border-t border-border">
        <PersonaSelector
          personas={personas}
          selectedId={persona.id}
          onChange={onPersonaChange}
        />
      </div>
    </div>
  );
}
