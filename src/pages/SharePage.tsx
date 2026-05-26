import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { apiClient } from '@/services/api-client';

interface SharedData {
  title: string;
  personaName?: string;
  messages: { role: string; content: string; createdAt: string }[];
  createdAt: string;
}

export function SharePage() {
  const { shareId } = useParams<{ shareId: string }>();
  const [data, setData] = useState<SharedData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!shareId) return;
    apiClient.getSharedConversation(shareId)
      .then(d => {
        setData(d);
        document.title = d.title || 'userbank';
        setMeta('og:title', d.title || 'userbank');
        setMeta('og:description', d.personaName
          ? `Chat with ${d.personaName} · ${d.messages.length} messages`
          : `${d.messages.length} messages`);
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));

    return () => {
      document.title = 'userbank';
      setMeta('og:title', 'userbank');
      setMeta('og:description', 'Shared conversation');
    };
  }, [shareId]);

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
        <p className="text-muted-foreground">{error || 'Share not found'}</p>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto max-w-[960px] px-4 py-3 flex items-center gap-3">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2.5 cursor-pointer group hover:opacity-80 transition-opacity"
          >
            <img src="/favicon.svg" alt="userbank" className="h-5 w-5 shrink-0 rounded-sm" />
            <span className="text-xs font-bold tracking-tight text-muted-foreground group-hover:text-foreground transition-colors">userbank</span>
            <span className="text-[11px] text-muted-foreground/40 group-hover:text-muted-foreground transition-colors">Open →</span>
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-[960px] px-4 py-10">
        <div className="mb-10">
          <h1 className="text-2xl font-bold tracking-tight">{data.title}</h1>
          <div className="flex items-center gap-2 mt-2">
            {data.personaName && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-medium">
                {data.personaName}
              </span>
            )}
            <span className="text-xs text-muted-foreground">
              {new Date(data.createdAt).toLocaleDateString()}
            </span>
          </div>
        </div>

        <div className="space-y-0">
          {data.messages.map((msg, i) => (
            <div key={i} className="group">
              <div className="py-4">
                <p className="text-xs font-semibold text-muted-foreground mb-2 px-1">
                  {msg.role === 'user' ? 'You' : data.personaName || 'AI'}
                </p>
                <div className={`rounded-xl px-4 py-3 leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-muted/40'
                    : 'bg-card/60 border border-border/50'
                }`}>
                  <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                </div>
              </div>
              {i < data.messages.length - 1 && (
                <div className="h-px bg-border/50 mx-1" />
              )}
            </div>
          ))}
        </div>

        <footer className="mt-14 pt-6 border-t border-border text-center">
          <p className="text-xs text-muted-foreground">Shared via userbank</p>
        </footer>
      </main>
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
