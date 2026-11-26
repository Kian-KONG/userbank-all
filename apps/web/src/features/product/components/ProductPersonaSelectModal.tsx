import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Check, X } from 'lucide-react';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { personaDisplayDescription } from '@/features/persona/lib/persona-display';
import { cn } from '@/lib/utils';
import type { Persona } from '@/types/persona';

const MAX_PERSONAS = 5;

interface Props {
  open: boolean;
  personas: Persona[];
  initialSelectedIds?: string[];
  onClose: () => void;
  onConfirm: (personaIds: string[]) => void;
}

export function ProductPersonaSelectModal({
  open,
  personas,
  initialSelectedIds,
  onClose,
  onConfirm,
}: Props) {
  const { t, i18n } = useTranslation();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (open) {
      setSelectedIds(new Set((initialSelectedIds ?? []).slice(0, MAX_PERSONAS)));
    }
  }, [open, initialSelectedIds]);

  if (!open) return null;

  const togglePersona = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else if (next.size < MAX_PERSONAS) {
        next.add(id);
      }
      return next;
    });
  };

  const handleConfirm = () => {
    if (selectedIds.size === 0) return;
    onConfirm(Array.from(selectedIds));
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
        aria-label={t('common.close')}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-persona-modal-title"
        className="relative z-10 flex max-h-[min(80vh,640px)] w-full max-w-lg flex-col rounded-lg border border-border bg-background shadow-lg"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div>
            <h2
              id="product-persona-modal-title"
              className="text-lg font-semibold text-foreground"
            >
              {t('product.selectPersonas')}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t('product.selectPersonasDesc', { max: MAX_PERSONAS })}
            </p>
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

        <div className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-none px-4 py-3">
          {personas.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              {t('product.noPersonas')}
            </p>
          ) : (
            <ul className="space-y-1">
              {personas.map((persona) => {
                const isSelected = selectedIds.has(persona.id);
                const atMax = selectedIds.size >= MAX_PERSONAS && !isSelected;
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
                          isSelected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border',
                        )}
                      >
                        {isSelected && <Check className="h-3 w-3" />}
                      </div>
                      <div className="flex h-12 w-12 shrink-0 items-end justify-end overflow-visible pr-0.5 pb-0.5">
                        <PersonaAvatar persona={persona} size="sm" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground">{persona.name}</p>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {personaDisplayDescription(persona, i18n.language) || persona.traits?.identity || ''}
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
            {t('product.selectedCount', { count: selectedIds.size, max: MAX_PERSONAS })}
          </span>
          <button
            type="button"
            disabled={selectedIds.size === 0}
            onClick={handleConfirm}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-40"
          >
            {t('product.runTest')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
