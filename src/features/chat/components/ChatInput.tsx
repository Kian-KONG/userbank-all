import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';
import { useAvailableChatModels } from '@/features/auth/hooks/useOrgFeatures';
import {
  CHAT_MODELS,
  allowedChatModelIds,
  chatModelLabel,
  persistComposerChatModel,
  readComposerChatModel,
  resolveComposerChatModel,
  type ChatModelId,
} from '@/lib/chat-models';

interface Props {
  onSend: (content: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

export function ChatInput({ onSend, disabled, placeholder }: Props) {
  const { t } = useTranslation();
  const orgId = useAppSelector(selectOrganizationId);
  const availableFromApi = useAvailableChatModels();
  const pickerModels = useMemo(() => {
    const allowed = allowedChatModelIds(availableFromApi);
    return allowed.length > 0 ? allowed : [...CHAT_MODELS];
  }, [availableFromApi]);
  const [value, setValue] = useState('');
  const [model, setModel] = useState<ChatModelId>(() => resolveComposerChatModel(orgId));
  const [modelOpen, setModelOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const next = resolveComposerChatModel(orgId, pickerModels);
    setModel(next);
    if (orgId && next !== readComposerChatModel(orgId)) {
      persistComposerChatModel(orgId, next);
    }
  }, [orgId, pickerModels]);

  useEffect(() => {
    if (!modelOpen) return;
    const handler = (event: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(event.target as Node)) {
        setModelOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [modelOpen]);

  const resize = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue('');
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.style.height = 'auto';
      }
    });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const handleModelChange = (next: ChatModelId) => {
    setModel(next);
    if (orgId) persistComposerChatModel(orgId, next);
    setModelOpen(false);
  };

  const canSend = !disabled && Boolean(value.trim());

  return (
    <form
      onSubmit={handleSubmit}
      className="shrink-0 px-4 lg:px-8 pb-5 pt-2 bg-background"
    >
      <div
        className={cn(
          'rounded-[24px] border border-border bg-[var(--color-bg-input)]',
          'px-3 pt-3 pb-2 shadow-sm',
        )}
      >
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            resize();
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder ?? t('chat.placeholder')}
          disabled={disabled}
          className="block w-full resize-none bg-transparent text-[14px] leading-6 text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50"
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <div ref={modelMenuRef} className="relative min-w-0">
            <button
              type="button"
              onClick={() => setModelOpen((open) => !open)}
              disabled={disabled}
              aria-haspopup="listbox"
              aria-expanded={modelOpen}
              aria-label={t('chat.selectModel')}
              className={cn(
                'inline-flex max-w-[220px] items-center gap-1 rounded-[8px] px-2.5 py-1',
                'text-[12px] font-medium text-muted-foreground transition-colors',
                'hover:bg-sidebar-hover hover:text-foreground',
                'disabled:opacity-50',
                modelOpen && 'bg-sidebar-hover text-foreground',
              )}
            >
              <span className="truncate">{chatModelLabel(model)}</span>
              <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 transition-transform', modelOpen && 'rotate-180')} />
            </button>
            {modelOpen && (
              <div
                role="listbox"
                className="absolute bottom-full left-0 z-50 mb-1.5 w-56 rounded-[10px] border border-border bg-card p-1 shadow-lg"
              >
                {pickerModels.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="option"
                    aria-selected={id === model}
                    onClick={() => handleModelChange(id)}
                    className={cn(
                      'flex w-full rounded-[8px] px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-sidebar-hover',
                      id === model ? 'bg-sidebar-active font-medium text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {chatModelLabel(id)}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="submit"
            disabled={!canSend}
            aria-label={t('chat.send')}
            className={cn(
              'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
              'bg-[var(--color-bg-button)] text-on-dark transition-opacity',
              'hover:opacity-90 disabled:opacity-30',
            )}
          >
            <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
          </button>
        </div>
      </div>
    </form>
  );
}
