import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ROUTES } from '@/constants';
import { useComposerChatModel } from '@/features/chat/hooks/useComposerChatModel';
import { chatModelLabel } from '@/lib/chat-models';

export function SettingsChatModelSection() {
  const { t } = useTranslation();
  const { model, loading } = useComposerChatModel();

  return (
    <Link
      to={ROUTES.SETTINGS_CHAT_MODEL}
      className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50"
    >
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{t('settings.chatModel.title')}</p>
        <p className="truncate text-xs text-muted-foreground">
          {loading ? t('common.loading') : chatModelLabel(model)}
        </p>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}
