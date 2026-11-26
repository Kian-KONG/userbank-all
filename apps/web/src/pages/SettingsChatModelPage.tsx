import { ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CenteredPage, SurfaceList } from '@/components/PageChrome';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ROUTES } from '@/constants';
import { useComposerChatModel } from '@/features/chat/hooks/useComposerChatModel';
import { chatModelLabel } from '@/lib/chat-models';
import { cn } from '@/lib/utils';

export function SettingsChatModelPage() {
  const { t } = useTranslation();
  const { models, model, selectModel, loading, notice } = useComposerChatModel();

  return (
    <CenteredPage>
      <div className="mb-6 flex items-start gap-3">
        <Link
          to={ROUTES.SETTINGS}
          className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent/50"
          aria-label={t('settings.chatModel.back')}
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-[20px] font-bold text-foreground">{t('settings.chatModel.pageTitle')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('settings.chatModel.subtitle')}</p>
        </div>
      </div>

      {notice && (
        <p className="mb-3 text-sm text-muted-foreground" role="status">{notice}</p>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-10">
          <LoadingSpinner />
        </div>
      ) : (
        <SurfaceList>
          {models.map((id) => {
            const selected = id === model;
            return (
              <button
                key={id}
                type="button"
                onClick={() => selectModel(id)}
                aria-pressed={selected}
                className={cn(
                  'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50',
                  selected && 'bg-sidebar-active',
                )}
              >
                <span className={cn(
                  'min-w-0 flex-1 text-sm',
                  selected ? 'font-medium text-foreground' : 'text-muted-foreground',
                )}
                >
                  {chatModelLabel(id)}
                </span>
                {selected ? (
                  <span className="text-xs text-muted-foreground">{t('settings.chatModel.current')}</span>
                ) : null}
              </button>
            );
          })}
        </SurfaceList>
      )}
    </CenteredPage>
  );
}
