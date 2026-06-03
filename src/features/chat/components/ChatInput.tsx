import { useTranslation } from 'react-i18next';
import { useState, type FormEvent } from 'react';
import { SendHorizonal } from 'lucide-react';
import { useChatStore } from '@/stores/chat';
import { cn } from '@/lib/utils';

interface Props {
  onSend: (content: string) => void;
  disabled?: boolean;
}

export function ChatInput({ onSend, disabled }: Props) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const { interviewStyle, setInterviewStyle } = useChatStore();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue('');
  };

  return (
    <form onSubmit={handleSubmit} className="shrink-0 p-4 border-t border-border bg-background">
      <div className="flex flex-wrap gap-2 mb-3">
        <button
          type="button"
          onClick={() => setInterviewStyle('interview_b2b')}
          className={cn(
            'px-3 py-1 text-xs font-medium rounded-md transition-colors',
            interviewStyle === 'interview_b2b'
              ? 'bg-tag text-tag-foreground'
              : 'bg-sidebar text-muted-foreground hover:bg-sidebar-hover',
          )}
        >
          {t('chat.interviewType.b2b')}
        </button>
        <button
          type="button"
          onClick={() => setInterviewStyle('interview_b2c')}
          className={cn(
            'px-3 py-1 text-xs font-medium rounded-md transition-colors',
            interviewStyle === 'interview_b2c'
              ? 'bg-tag text-tag-foreground'
              : 'bg-sidebar text-muted-foreground hover:bg-sidebar-hover',
          )}
        >
          {t('chat.interviewType.b2c')}
        </button>
      </div>
      <div className="flex items-center gap-2 rounded-md bg-[var(--color-bg-input)] p-2">
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t('chat.placeholder')}
          disabled={disabled}
          className="flex-1 min-h-[40px] bg-transparent px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={disabled || !value.trim()}
          aria-label={t('chat.send')}
          className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-md bg-[var(--color-bg-button)] text-on-dark hover:opacity-90 transition-opacity disabled:opacity-40"
        >
          <SendHorizonal className="h-4 w-4" />
        </button>
      </div>
    </form>
  );
}
