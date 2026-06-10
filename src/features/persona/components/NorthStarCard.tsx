import { Calendar, MessageCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { INTERVIEW_THEME } from '@/lib/interview-style';
import type { InterviewStyle } from '@/lib/interview-style';
import type { Persona } from '@/types/persona';

interface Props {
  persona: Persona;
  onClick: () => void;
}

function formatLastConversation(iso: string | undefined, fallback: string): string {
  if (!iso) return fallback;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function segmentToInterviewStyle(segment: NonNullable<Persona['traits']>['segment']): InterviewStyle | null {
  if (segment === 'B2B') return 'interview_b2b';
  if (segment === 'B2C') return 'interview_b2c';
  return null;
}

export function NorthStarCard({ persona, onClick }: Props) {
  const { t } = useTranslation();
  const detail = persona.description || persona.traits?.identity;
  const traits = persona.traits;
  const category = traits?.category?.trim() || t('landing.northStar.uncategorized');
  const segmentStyle = segmentToInterviewStyle(traits?.segment);
  const theme = segmentStyle ? INTERVIEW_THEME[segmentStyle] : null;
  const conversationCount = traits?.conversationCount ?? 0;
  const lastConversation = formatLastConversation(
    traits?.lastConversationTime,
    t('landing.northStar.noConversations'),
  );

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
      className="flex h-[328px] w-[264px] shrink-0 flex-col rounded-[10px] bg-[#f9f9f9] p-4 text-left transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex flex-col items-center text-center">
        <PersonaAvatar
          persona={persona}
          size="northStar"
          audience={segmentStyle ?? undefined}
        />
        <h3 className="mt-3 w-full truncate text-[20px] font-bold text-foreground">{persona.name}</h3>
        <p className="mt-1 w-full truncate text-[15px] text-muted-foreground">{category}</p>
      </div>

      {detail && (
        <p className="mt-4 flex-1 text-xs leading-relaxed text-muted-foreground/80 line-clamp-[8]">
          {detail}
        </p>
      )}
      {!detail && <div className="mt-4 flex-1" />}

      <div className="mt-3 flex min-w-0 flex-wrap justify-center gap-1.5">
        {tags.map(({ icon: Icon, text }, index) => (
          <span
            key={`${text}-${index}`}
            className="inline-flex max-w-full items-center gap-1 rounded-[12px] px-2.5 py-0.5 text-[11px] leading-snug break-words"
            style={{
              backgroundColor: theme?.soft16 ?? 'rgba(0, 0, 0, 0.06)',
              color: theme?.solid ?? '#43464a',
            }}
          >
            <Icon className="h-3 w-3 shrink-0" aria-hidden />
            {text}
          </span>
        ))}
      </div>
    </button>
  );
}
