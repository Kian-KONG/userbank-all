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

export function RecentlyChattedCard({ conversation, persona, onContinue }: Props) {
  const { t } = useTranslation();
  const preview = conversation.title.trim() || t('chat.newConversation');

  return (
    <article className="flex flex-col rounded-md border border-border bg-background p-4 shadow-sm min-h-[220px]">
      <div className="flex items-start gap-3">
        <PersonaAvatar persona={persona} size="sm" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold truncate">{persona.name}</h3>
          <p className="text-xs text-muted-foreground truncate mt-0.5">
            {persona.description || persona.traits?.identity}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {relativeTime(conversation.updatedAt, t)}
          </p>
        </div>
      </div>

      <p className="mt-4 flex-1 text-xs leading-relaxed text-muted-foreground/80 line-clamp-4">
        {preview}
      </p>

      <button
        type="button"
        onClick={onContinue}
        className="mt-4 self-start text-sm font-medium text-link hover:opacity-80 transition-opacity"
      >
        {t('landing.recent.continue')}
      </button>
    </article>
  );
}
