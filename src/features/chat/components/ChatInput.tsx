import { useTranslation } from 'react-i18next';
import { useState, type FormEvent } from 'react';
import { cn } from '@/lib/utils';

interface Props {
  onSend: (content: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

export function ChatInput({ onSend, disabled, placeholder }: Props) {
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
          'flex items-center gap-2 rounded-[10px] border border-border bg-[var(--color-bg-input)]',
          'py-1.5 pl-3 pr-2 shadow-sm',
        )}
      >
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder ?? t('chat.continueChat')}
          disabled={disabled}
          className="flex-1 min-h-[44px] bg-transparent text-[14px] text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={disabled || !value.trim()}
          className="shrink-0 rounded-[10px] bg-[var(--color-bg-button)] px-5 py-2 text-[14px] font-medium text-on-dark hover:opacity-90 transition-opacity disabled:opacity-40"
        >
          {t('chat.send')}
        </button>
      </div>
    </form>
  );
}
