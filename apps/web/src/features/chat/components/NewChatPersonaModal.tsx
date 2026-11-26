import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Check, X } from 'lucide-react';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { personaDisplayDescription } from '@/features/persona/lib/persona-display';
import { INTERVIEW_THEME, personaMatchesStyle, type InterviewStyle } from '@/lib/interview-style';
import { cn } from '@/lib/utils';
import type { Persona } from '@/types/persona';

const MAX_GROUP_SIZE = 5;

interface Props {
  open: boolean;
  style: InterviewStyle;
  personas: Persona[];
  onClose: () => void;
  onSelect: (personaIds: string[]) => void;
}

export function NewChatPersonaModal({ open, style, personas, onClose, onSelect }: Props) {
  const { t, i18n } = useTranslation();
  const theme = INTERVIEW_THEME[style];
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const filteredPersonas = useMemo(
    () => personas.filter((p) => personaMatchesStyle(p.traits?.segment, style)),
    [personas, style],
  );

  if (!open) return null;

  const title =
    style === 'interview_b2b'
      ? t('chat.newChatModal.titleB2B')
      : t('chat.newChatModal.titleB2C');

  const togglePersona = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else if (next.size < MAX_GROUP_SIZE) {
        next.add(id);
      }
      return next;
    });
  };

  const handleConfirm = () => {
    if (selectedIds.size === 0) return;
    onSelect(Array.from(selectedIds));
    setSelectedIds(new Set());
    onClose();
  };

  const handleClose = () => {
    setSelectedIds(new Set());
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/40"
        onClick={handleClose}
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
            <p className="mt-1 text-sm text-muted-foreground">{t('chat.newChatModal.selectMultiple')}</p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover"
            aria-label={t('common.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-none px-4 py-3">
          {filteredPersonas.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              {t('persona.pool.emptyDesc')}
            </p>
          ) : (
            <ul className="space-y-1">
              {filteredPersonas.map((persona) => {
                const isSelected = selectedIds.has(persona.id);
                const atMax = selectedIds.size >= MAX_GROUP_SIZE && !isSelected;
                return (
                  <li key={persona.id}>
                    <button
                      type="button"
                      disabled={atMax}
                      onClick={() => togglePersona(persona.id)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-md px-3 py-3 text-left transition-colors hover:bg-sidebar-hover',
                        isSelected && 'bg-sidebar-hover',
                        atMax && 'opacity-40 cursor-not-allowed',
                      )}
                    >
                      <div
                        className={cn(
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded border',
                          isSelected ? 'text-white' : 'border-border',
                        )}
                        style={
                          isSelected
                            ? { borderColor: theme.solid, backgroundColor: theme.solid }
                            : undefined
                        }
                      >
                        {isSelected && <Check className="h-3 w-3" />}
                      </div>
                      <div className="flex h-12 w-12 shrink-0 items-end justify-end overflow-visible pr-0.5 pb-0.5">
                        <PersonaAvatar persona={persona} size="sm" audience={style} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground">{persona.name}</p>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {personaDisplayDescription(persona, i18n.language) || t('chat.defaultPersona')}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-4">
          <span className="text-xs text-muted-foreground">
            {t('chat.newChatModal.selectedCount', { count: selectedIds.size, max: MAX_GROUP_SIZE })}
          </span>
          <button
            type="button"
            disabled={selectedIds.size === 0}
            onClick={handleConfirm}
            className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
            style={{ backgroundColor: theme.solid }}
          >
            {t('chat.newChatModal.confirm')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
