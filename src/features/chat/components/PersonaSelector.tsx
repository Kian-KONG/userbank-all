import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronUp, Bot } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { avatarColor, avatarInitials } from '@/lib/avatar-utils';
import type { Persona } from '@/types/persona';

interface Props {
  personas: Persona[];
  selectedId: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}

export function PersonaSelector({ personas, selectedId, onChange, disabled }: Props) {
  const { t } = useTranslation();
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
        disabled={disabled}
        className={cn(
          'flex items-center gap-1.5 h-10 rounded-md border px-3 text-sm transition-colors',
          'border-border bg-card text-muted-foreground',
          'hover:bg-accent/50 disabled:opacity-50',
          open && 'ring-1 ring-ring',
        )}
      >
        <span className="truncate max-w-[120px]">
          {selected ? selected.name : t('chat.defaultPersona')}
        </span>
        <ChevronUp className={cn('h-4 w-4 shrink-0 transition-transform duration-150', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="absolute bottom-full left-0 mb-1 w-64 rounded-md border border-border bg-card shadow-2 z-50 py-1">
          <button
            type="button"
            onClick={() => { onChange(''); setOpen(false); }}
            className={cn(
              'w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors rounded-md mx-1 flex items-center gap-2',
              !selectedId ? 'text-primary font-medium bg-primary/5' : 'text-muted-foreground',
            )}
          >
            <span className="flex h-6 w-6 items-center justify-center shrink-0">
              <Bot className="h-4 w-4" />
            </span>
            <div>
              <div className="font-medium">{t('chat.defaultPersona')}</div>
            </div>
          </button>
          <div className="mx-1 my-0.5 border-t border-border" />
          {personas.map((p) => {
            const color = avatarColor(p.name);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => { onChange(p.id); setOpen(false); }}
                className={cn(
                  'w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors rounded-md mx-1 flex items-center gap-2',
                  p.id === selectedId ? 'text-primary font-medium bg-primary/5' : 'text-muted-foreground',
                )}
              >
                <Avatar className="h-6 w-6 shrink-0">
                  {p.avatar ? (
                    <AvatarImage src={p.avatar} alt={p.name} />
                  ) : null}
                  <AvatarFallback className="text-[10px]" style={{ backgroundColor: color, color: '#fff' }}>
                    {avatarInitials(p.name)}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <div className="font-medium truncate">{p.name}</div>
                  {p.description && (
                    <div className="text-xs text-muted-foreground/70 truncate mt-0.5">{p.description}</div>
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
