import { Calendar, MessageCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppSelector } from '@/app/hooks';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { PERSONA_CARD_CLASS } from '@/features/persona/lib/persona-card-class';
import { personaDisplayCategory, personaDisplayDescription } from '@/features/persona/lib/persona-display';
import { selectIsDark } from '@/features/theme/model/theme-selectors';
import { formatConversationDate } from '@/lib/conversation-stats';
import { INTERVIEW_THEME, segmentToInterviewStyle } from '@/lib/interview-style';
import { cn } from '@/lib/utils';
import type { Persona } from '@/types/persona';
import { PersonaMarketLabels } from './PersonaMarketLabels';

interface Props {
  persona: Persona;
  onClick: () => void;
  lastConversationAt?: string | null;
  conversationCount?: number;
}

export function NorthStarCard({
  persona,
  onClick,
  lastConversationAt,
  conversationCount: conversationCountProp,
}: Props) {
  const { t, i18n } = useTranslation();
  const detail = personaDisplayDescription(persona, i18n.language);
  const traits = persona.traits;
  const category = personaDisplayCategory(persona, i18n.language) || t('landing.northStar.uncategorized');
  const isDark = useAppSelector(selectIsDark);
  const segmentStyle = segmentToInterviewStyle(traits?.segment);
  const theme = segmentStyle ? INTERVIEW_THEME[segmentStyle] : null;
  const tagStyle = theme
    ? {
        backgroundColor: isDark ? theme.softDark : theme.soft,
        color: 'hsl(var(--foreground))',
      }
    : {
        backgroundColor: 'hsl(var(--background))',
        color: 'hsl(var(--foreground) / 0.7)',
      };
  const conversationCount = conversationCountProp ?? traits?.conversationCount ?? 0;
  const lastConversationIso = lastConversationAt ?? traits?.lastConversationTime;
  const lastConversation = lastConversationIso
    ? formatConversationDate(lastConversationIso)
    : t('landing.northStar.noConversations');

  const tags = [
    { icon: Calendar, text: lastConversation },
    {
      icon: MessageCircle,
      text: t('landing.northStar.conversationCount', { count: conversationCount }),
    },
  ];

  return (
    <button
      type="button"
      onClick={onClick}
      className={`${PERSONA_CARD_CLASS} p-4 text-left hover:opacity-90`}
    >
      <div className="flex flex-col items-center text-center">
        <PersonaAvatar
          persona={persona}
          size="northStar"
          audience={segmentStyle ?? undefined}
        />
        <h3 className="mt-3 w-full truncate text-[20px] font-bold text-foreground">{persona.name}</h3>
        <p className="mt-1 w-full truncate text-[15px] text-foreground/70">{category}</p>
        <PersonaMarketLabels persona={persona} className="mt-1.5 text-foreground/70" />
      </div>

      {detail && (
        <p className="mt-4 flex-1 text-xs leading-relaxed text-foreground/60 line-clamp-[8]">
          {detail}
        </p>
      )}
      {!detail && <div className="mt-4 flex-1" />}

      <div className="mt-3 flex min-w-0 flex-wrap justify-center gap-1.5">
        {tags.map(({ icon: Icon, text }, index) => (
          <span
            key={`${text}-${index}`}
            className={cn(
              'inline-flex max-w-full items-center gap-1 rounded-[12px] px-2.5 py-0.5 text-[11px] leading-snug break-words',
              !theme && 'border border-border',
            )}
            style={tagStyle}
          >
            <Icon className="h-3 w-3 shrink-0" aria-hidden />
            {text}
          </span>
        ))}
      </div>
    </button>
  );
}
