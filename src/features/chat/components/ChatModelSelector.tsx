import { Bot } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { type ChatModelId, persistChatModel } from '@/lib/chat-models';
import { useAuthStore } from '@/stores/auth';

interface Props {
  models: readonly string[];
  value: ChatModelId;
  onChange: (model: ChatModelId) => void;
  disabled?: boolean;
  className?: string;
}

export function ChatModelSelector({ models, value, onChange, disabled = false, className }: Props) {
  const { t } = useTranslation();
  const organizationId = useAuthStore((state) => state.organizationId);

  const handleChange = (nextModel: string) => {
    if (!models.includes(nextModel)) return;
    const model = nextModel as ChatModelId;
    onChange(model);
    if (organizationId) {
      persistChatModel(organizationId, model);
    }
  };

  return (
    <div className={cn('flex items-center gap-1.5 rounded-[8px] border border-border bg-background px-2.5 py-1.5', className)}>
      <Bot className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <select
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        disabled={disabled}
        className="min-w-0 max-w-[180px] bg-transparent text-sm text-foreground border-none outline-none cursor-pointer appearance-none disabled:cursor-not-allowed disabled:opacity-50 truncate"
        aria-label={t('chat.model.label')}
      >
        {models.map((model) => (
          <option key={model} value={model}>
            {model}
          </option>
        ))}
      </select>
    </div>
  );
}
