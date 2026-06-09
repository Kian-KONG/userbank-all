import { useTranslation } from 'react-i18next';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { PersonaTag } from '@/components/PersonaTag';
import type { InterviewStyle } from '@/lib/interview-style';
import type { Persona } from '@/types/persona';

interface Props {
  persona: Persona;
  label: string;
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

export function NorthStarCard({ persona, label, onClick }: Props) {
  const { t } = useTranslation();
  const detail = persona.description || persona.traits?.identity;
  const traits = persona.traits;
  const category = traits?.category?.trim() || t('landing.northStar.uncategorized');
  const segmentStyle = segmentToInterviewStyle(traits?.segment);
  const conversationCount = traits?.conversationCount ?? 0;
  const lastConversation = formatLastConversation(
    traits?.lastConversationTime,
    t('landing.northStar.noConversations'),
  );
  const tags = [
    category,
    lastConversation,
    t('landing.northStar.conversationCount', { count: conversationCount }),
  ];

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-[328px] w-[264px] shrink-0 flex-col rounded-[10px] bg-[#f9f9f9] p-4 text-left transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-center gap-3">
        <PersonaAvatar
          persona={persona}
          size="northStar"
          audience={segmentStyle ?? undefined}
        />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-foreground">{persona.name}</h3>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{label}</p>
        </div>
      </div>

      {detail && (
        <p className="mt-4 flex-1 text-xs leading-relaxed text-muted-foreground/80 line-clamp-[8]">
          {detail}
        </p>
      )}
      {!detail && <div className="mt-4 flex-1" />}

      <div className="mt-3 flex min-w-0 flex-wrap gap-1.5">
        {tags.map((tag, index) => (
          <PersonaTag key={`${tag}-${index}`} className="text-[11px]">
            {tag}
          </PersonaTag>
        ))}
      </div>
    </button>
  );
}
