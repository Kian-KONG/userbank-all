import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { INTERVIEW_THEME, type InterviewStyle } from '@/lib/interview-style';
import type { Persona } from '@/types/persona';

interface Props {
  open: boolean;
  style: InterviewStyle;
  personas: Persona[];
  onClose: () => void;
  onSelect: (personaId: string) => void;
}

export function NewChatPersonaModal({ open, style, personas, onClose, onSelect }: Props) {
  const { t } = useTranslation();
  const theme = INTERVIEW_THEME[style];

  if (!open) return null;

  const title =
    style === 'interview_b2b'
      ? t('chat.newChatModal.titleB2B')
      : t('chat.newChatModal.titleB2C');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
        aria-label={t('common.close')}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-chat-persona-modal-title"
        className="relative z-10 flex max-h-[min(80vh,640px)] w-full max-w-lg flex-col rounded-lg border border-border bg-background shadow-lg"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div>
            <h2
              id="new-chat-persona-modal-title"
              className="text-lg font-semibold text-foreground"
              style={{ color: theme.solid }}
            >
              {title}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{t('chat.newChatModal.subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover"
            aria-label={t('common.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto scrollbar-none px-3 py-3">
          {personas.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              {t('persona.pool.emptyDesc')}
            </p>
          ) : (
            <ul className="space-y-1">
              {personas.map((persona) => (
                <li key={persona.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(persona.id)}
                    className="flex w-full items-center gap-3 rounded-md px-3 py-3 text-left transition-colors hover:bg-sidebar-hover"
                  >
                    <PersonaAvatar persona={persona} size="sm" audience={style} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{persona.name}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {persona.description || persona.traits?.identity || t('chat.defaultPersona')}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
