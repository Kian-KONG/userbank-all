import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { personaDisplayDescription } from '@/features/persona/lib/persona-display';
import type { Persona } from '@/types/persona';

interface Props {
  personas: Persona[];
  selectedId: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}

export function PersonaSelector({ personas, selectedId, onChange, disabled }: Props) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const selected = personas.find((p) => p.id === selectedId);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        disabled={disabled || !selected}
        className={cn(
          'flex items-center gap-2 h-9 rounded-md border px-2.5 text-sm transition-colors max-w-[180px]',
          'border-border bg-background text-foreground',
          'hover:bg-sidebar-hover disabled:opacity-50',
          open && 'ring-1 ring-ring',
        )}
      >
        {selected && <PersonaAvatar persona={selected} size="sm" />}
        <span className="truncate flex-1 text-left">
          {selected?.name ?? t('chat.defaultPersona')}
        </span>
        <ChevronDown
          className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div className="absolute top-full left-0 mt-1 w-72 rounded-md border border-border bg-card shadow-lg z-50 py-1 max-h-64 overflow-y-auto">
          {personas.map((p) => {
            const description = personaDisplayDescription(p, i18n.language);
            return (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onChange(p.id);
                setOpen(false);
              }}
              className={cn(
                'w-full text-left px-3 py-2 text-sm hover:bg-sidebar-hover transition-colors flex items-center gap-2',
                p.id === selectedId ? 'bg-sidebar-active font-medium' : 'text-muted-foreground',
              )}
            >
              <PersonaAvatar persona={p} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="font-medium truncate">{p.name}</div>
                {description && (
                  <div className="text-xs text-muted-foreground truncate mt-0.5">{description}</div>
                )}
              </div>
            </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
