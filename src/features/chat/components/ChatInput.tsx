import { useTranslation } from 'react-i18next';
import { useState, type FormEvent } from 'react';
import { cn } from '@/lib/utils';

interface Props {
  onSend: (content: string) => void;
  disabled?: boolean;
}

export function ChatInput({ onSend, disabled }: Props) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="shrink-0 px-4 lg:px-8 pb-5 pt-2 bg-background"
    >
      <div
        className={cn(
          'flex items-center gap-2 rounded-[var(--radius-pill)] border border-border bg-[var(--color-bg-input)]',
          'px-4 py-1.5 shadow-sm',
        )}
      >
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t('chat.continueChat')}
          disabled={disabled}
          className="flex-1 min-h-[44px] bg-transparent px-1 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={disabled || !value.trim()}
          className="shrink-0 rounded-[var(--radius-pill)] bg-[var(--color-bg-button)] px-5 py-2 text-sm font-medium text-on-dark hover:opacity-90 transition-opacity disabled:opacity-40"
        >
          {t('chat.send')}
        </button>
      </div>
    </form>
  );
}
