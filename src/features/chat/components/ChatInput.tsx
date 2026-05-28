import { useTranslation } from 'react-i18next';
import { useState, type FormEvent } from "react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { SendHorizonal } from "lucide-react";
import { useChatStore } from '../../../stores/chat';

interface Props {
  onSend: (content: string) => void;
  disabled?: boolean;
}

export function ChatInput({ onSend, disabled }: Props) {
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  const { interviewStyle, setInterviewStyle } = useChatStore();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue("");
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-2 py-3 px-4"
    >
      <div className="flex">
        <button
          type="button"
          onClick={() => setInterviewStyle('interview_b2b')}
          className={`h-9 px-3 text-xs font-medium rounded-l-sm transition-colors ${
            interviewStyle === 'interview_b2b'
              ? 'bg-primary text-primary-foreground'
              : 'bg-card shadow-sm text-muted-foreground hover:text-foreground'
          }`}
        >
          {t('chat.interviewType.b2b')}
        </button>
        <button
          type="button"
          onClick={() => setInterviewStyle('interview_b2c')}
          className={`h-9 px-3 text-xs font-medium rounded-r-sm transition-colors ${
            interviewStyle === 'interview_b2c'
              ? 'bg-primary text-primary-foreground'
              : 'bg-card shadow-sm text-muted-foreground hover:text-foreground'
          }`}
        >
          {t('chat.interviewType.b2c')}
        </button>
      </div>
      <div className="flex items-center gap-2">
        <Input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t('chat.placeholder')}
          disabled={disabled}
          className="flex-1 min-h-[44px] px-4"
        />
        <Button
          type="submit"
          size="icon"
          disabled={disabled || !value.trim()}
          aria-label={t('chat.send')}
        >
          <SendHorizonal className="h-4 w-4" />
        </Button>
      </div>
    </form>
  );
}
