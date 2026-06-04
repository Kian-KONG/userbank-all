import { useTranslation } from 'react-i18next';
import type { Conversation } from '@/types/chat';
import type { Persona } from '@/types/persona';
import { PersonaAvatar } from '@/components/PersonaAvatar';

interface Props {
  conversation: Conversation;
  persona: Persona;
  onContinue: () => void;
}

function relativeTime(iso: string, t: ReturnType<typeof useTranslation>['t']): string {
  const then = new Date(iso).getTime();
  const now = Date.now();
  const diffDays = Math.floor((now - then) / 86400000);
  if (diffDays <= 0) return t('landing.recent.today');
  if (diffDays === 1) return t('landing.recent.yesterday');
  return t('landing.recent.daysAgo', { count: diffDays });
}

function DateDivider({ label }: { label: string }) {
  return (
    <div className="relative my-3 flex w-full items-center">
      <div className="h-px flex-1 bg-border" />
      <span className="shrink-0 bg-background px-2 text-xs text-muted-foreground">{label}</span>
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}

export function RecentlyChattedCard({ conversation, persona, onContinue }: Props) {
  const { t } = useTranslation();
  const preview = conversation.title.trim() || t('chat.newConversation');

  return (
    <article className="flex h-[224px] w-[224px] shrink-0 flex-col rounded-[10px] border border-border bg-background p-4 text-left">
      <div className="flex items-center gap-3">
        <PersonaAvatar persona={persona} size="recent" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold">{persona.name}</h3>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {persona.description || persona.traits?.identity}
          </p>
        </div>
      </div>

      <DateDivider label={relativeTime(conversation.updatedAt, t)} />

      <p className="flex-1 text-xs leading-relaxed text-muted-foreground/80 line-clamp-3">
        {preview}
      </p>

      <button
        type="button"
        onClick={onContinue}
        className="mt-2 w-full text-center text-sm font-medium text-link hover:opacity-80 transition-opacity"
      >
        {t('landing.recent.continue')}
      </button>
    </article>
  );
}
