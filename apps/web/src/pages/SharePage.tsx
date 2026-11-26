import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppLogo } from '@/components/AppLogo';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { APP_NAME } from '@/constants';
import { getErrorMessage } from '@/lib/errors';
import { apiClient } from '@/services/api-client';
import type { SharedConversation } from '@/types/chat';

export function SharePage() {
  const { t } = useTranslation();
  const { shareId } = useParams<{ shareId: string }>();
  const [data, setData] = useState<SharedConversation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    // Reset on shareId change so a stale conversation never flashes while the
    // new one loads, and ignore responses from superseded requests.
    let cancelled = false;
    setData(null);
    setError('');
    setLoading(true);
    if (!shareId) {
      setLoading(false);
      return;
    }
    apiClient.getSharedConversation(shareId)
      .then(d => {
        if (cancelled) return;
        setData(d);
        document.title = d.title || APP_NAME;
        setMeta('og:title', d.title || APP_NAME);
        setMeta(
          'og:description',
          d.personaName
            ? t('share.ogDescriptionWithPersona', { persona: d.personaName, count: d.messages.length })
            : t('share.ogDescription', { count: d.messages.length }),
        );
      })
      .catch(e => {
        if (cancelled) return;
        setError(getErrorMessage(e, 'Failed to load the shared conversation.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      document.title = APP_NAME;
      setMeta('og:title', APP_NAME);
      setMeta('og:description', t('share.ogDefault'));
    };
  }, [shareId, t]);

  if (loading) {
    return (
      <div className="min-h-dvh bg-background flex items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-dvh bg-background flex items-center justify-center">
        <p className="text-muted-foreground">{error || t('share.notFound')}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-dvh bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto max-w-[960px] px-4 py-3">
          <a
            href="/"
            className="inline-flex items-center gap-2 text-[1.25rem] font-bold no-underline hover:opacity-80 transition-opacity"
          >
            <AppLogo className="h-8 w-8" />
            {APP_NAME}
          </a>
        </div>
      </header>

      <main className="flex-1 mx-auto max-w-[960px] px-4 py-6 w-full">
        <div className="mb-10">
          <h1 className="truncate text-[1.25rem] font-bold tracking-tight" title={data.title}>
            {data.title}
          </h1>
          <div className="flex items-center gap-2 mt-2">
            {data.personaName && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-medium">
                {data.personaName}
              </span>
            )}
            <span className="text-xs text-muted-foreground">
              {data.createdAt ? new Date(data.createdAt).toLocaleDateString() : ''}
            </span>
          </div>
        </div>

        <div className="space-y-0">
          {data.messages.map((msg, i) => (
            <div key={i} className="group">
              <div className="py-4">
                <p className="text-xs font-semibold text-muted-foreground mb-2 px-1">
                  {msg.role === 'user' ? t('chat.you') : data.personaName || t('chat.ai')}
                </p>
                <div className="rounded-sm px-4 py-3 leading-relaxed border">
                  <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                </div>
              </div>
              {i < data.messages.length - 1 && (
                <div className="h-px bg-border/50 mx-1" />
              )}
            </div>
          ))}
        </div>
      </main>

      <footer className="border-t border-border text-center py-4">
        <p className="text-xs text-muted-foreground">{t('share.sharedVia', { app: APP_NAME })}</p>
      </footer>
    </div>
  );
}

function setMeta(property: string, content: string) {
  let el = document.querySelector(`meta[property="${property}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('property', property);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}
