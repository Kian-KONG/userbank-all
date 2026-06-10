import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { PersonaAudienceBadge } from '@/components/PersonaAudienceBadge';
import { avatarColor, avatarInitials, avatarShapeIndex } from '@/lib/avatar-utils';
import type { InterviewStyle } from '@/lib/interview-style';
import type { Persona } from '@/types/persona';

interface Props {
  persona: Persona;
  size?: 'sm' | 'md' | 'lg' | 'history' | 'recent' | 'northStar';
  audience?: InterviewStyle;
}

const sizeMap = {
  sm: { container: 'h-10 w-10', shape: 40, fallback: 'text-xs' },
  history: { container: 'h-14 w-14', shape: 56, fallback: 'text-sm' },
  md: { container: 'h-20 w-20', shape: 80, fallback: 'text-lg' },
  lg: { container: 'h-24 w-24', shape: 96, fallback: 'text-2xl' },
  recent: { container: 'h-[74px] w-[74px]', shape: 74, fallback: 'text-xl' },
  northStar: { container: 'h-[111px] w-[111px]', shape: 111, fallback: 'text-3xl' },
} as const;

export function PersonaAvatar({ persona, size = 'md', audience }: Props) {
  const color = avatarColor(persona.name);
  const initials = avatarInitials(persona.name);
  const shapeIndex = avatarShapeIndex(persona.name);
  const s = sizeMap[size];

  const avatarNode = persona.avatar?.startsWith('emoji:') ? (
    <MvShape color={color} shapeIndex={shapeIndex} className={s.container} />
  ) : (
    <Avatar className={`${s.container} ring-1 ring-border shrink-0`}>
      {persona.avatar ? (
        <AvatarImage src={persona.avatar} alt={persona.name} />
      ) : null}
      <AvatarFallback
        className={s.fallback}
        style={{ backgroundColor: color, color: '#fff' }}
      >
        {initials}
      </AvatarFallback>
    </Avatar>
  );

  if (!audience) return avatarNode;

  const badgeSize = size === 'northStar' ? 'lg' : 'sm';

  return (
    <div className="relative shrink-0 overflow-visible">
      {avatarNode}
      <PersonaAudienceBadge style={audience} size={badgeSize} />
    </div>
  );
}

function MvShape({ color, shapeIndex, className }: { color: string; shapeIndex: number; className: string }) {
  const S = 64;
  const c = color;
  // 6 distinct MV-inspired geometric characters with layered detail

  const shapes: Record<number, React.ReactNode> = {

    /* Ida — cone hat, cape, body, feet, hat stripe */
    0: (
      <g>
        <polygon points="32,4 17,30 47,30" fill={c} opacity={0.6} />
        <polygon points="32,8 21,30 43,30" fill={c} />
        <rect x="28" y="22" width="8" height="3" rx="1" fill={c} opacity={0.35} />
        <rect x="11" y="28" width="42" height="8" rx="3" fill={c} opacity={0.5} />
        <rect x="17" y="28" width="30" height="24" rx="5" fill={c} />
        <rect x="20" y="36" width="24" height="2" rx="1" fill={c} opacity={0.3} />
        <rect x="20" y="42" width="24" height="2" rx="1" fill={c} opacity={0.3} />
        <rect x="21" y="52" width="8" height="10" rx="3" fill={c} opacity={0.7} />
        <rect x="35" y="52" width="8" height="10" rx="3" fill={c} opacity={0.7} />
      </g>
    ),

    /* Totem — 5 blocks, face mark, side notches */
    1: (
      <g>
        <rect x="24" y="6" width="16" height="10" rx="3" fill={c} opacity={0.55} />
        <circle cx="32" cy="10" r="3" fill={c} opacity={0.35} />
        <rect x="21" y="17" width="22" height="10" rx="3" fill={c} opacity={0.7} />
        <rect x="23" y="20" width="6" height="4" rx="1" fill={c} opacity={0.4} />
        <rect x="35" y="20" width="6" height="4" rx="1" fill={c} opacity={0.4} />
        <rect x="18" y="28" width="28" height="10" rx="3" fill={c} opacity={0.85} />
        <rect x="15" y="39" width="34" height="11" rx="3" fill={c} />
        <rect x="12" y="51" width="40" height="11" rx="4" fill={c} opacity={0.9} />
      </g>
    ),

    /* Circle head — head+inner, neck, shoulders, arms, body stripe */
    2: (
      <g>
        <circle cx="32" cy="12" r="10" fill={c} />
        <circle cx="32" cy="12" r="5" fill={c} opacity={0.35} />
        <rect x="28" y="22" width="8" height="5" rx="2" fill={c} opacity={0.7} />
        <polygon points="10,46 54,46 48,27 16,27" fill={c} opacity={0.5} />
        <polygon points="14,44 50,44 46,29 18,29" fill={c} />
        <rect x="7" y="40" width="10" height="5" rx="2" fill={c} opacity={0.65} />
        <rect x="47" y="40" width="10" height="5" rx="2" fill={c} opacity={0.65} />
        <rect x="22" y="35" width="20" height="2" rx="1" fill={c} opacity={0.25} />
        <rect x="24" y="46" width="7" height="14" rx="3" fill={c} opacity={0.8} />
        <rect x="33" y="46" width="7" height="14" rx="3" fill={c} opacity={0.8} />
      </g>
    ),

    /* Diamond — outer, mid, inner, corner accents, cross lines */
    3: (
      <g>
        <polygon points="32,3 61,32 32,61 3,32" fill={c} opacity={0.4} />
        <polygon points="32,7 57,32 32,57 7,32" fill={c} />
        <polygon points="32,14 50,32 32,50 14,32" fill={c} opacity={0.35} />
        <line x1="32" y1="10" x2="32" y2="54" stroke={c} strokeWidth="1.5" opacity={0.25} />
        <line x1="10" y1="32" x2="54" y2="32" stroke={c} strokeWidth="1.5" opacity={0.25} />
        <circle cx="32" cy="32" r="3" fill={c} opacity={0.5} />
        <circle cx="17" cy="17" r="2" fill={c} opacity={0.3} />
        <circle cx="47" cy="17" r="2" fill={c} opacity={0.3} />
        <circle cx="17" cy="47" r="2" fill={c} opacity={0.3} />
        <circle cx="47" cy="47" r="2" fill={c} opacity={0.3} />
      </g>
    ),

    /* Arch — dome, keystone, lintel, pillars, caps, steps */
    4: (
      <g>
        <path d="M14,34 A18,18 0 0,1 50,34 Z" fill={c} />
        <path d="M14,36 A16,16 0 0,1 50,36 Z" fill={c} opacity={0.4} />
        <rect x="29" y="32" width="6" height="5" rx="1" fill={c} opacity={0.55} />
        <rect x="10" y="38" width="44" height="4" rx="1" fill={c} />
        <rect x="12" y="42" width="16" height="16" rx="2" fill={c} opacity={0.85} />
        <rect x="36" y="42" width="16" height="16" rx="2" fill={c} opacity={0.85} />
        <rect x="10" y="55" width="18" height="4" rx="1" fill={c} opacity={0.65} />
        <rect x="35" y="55" width="19" height="4" rx="1" fill={c} opacity={0.65} />
        <rect x="6" y="59" width="8" height="4" rx="1" fill={c} opacity={0.4} />
        <rect x="18" y="59" width="10" height="4" rx="1" fill={c} opacity={0.4} />
        <rect x="36" y="59" width="10" height="4" rx="1" fill={c} opacity={0.4} />
        <rect x="50" y="59" width="8" height="4" rx="1" fill={c} opacity={0.4} />
      </g>
    ),

    /* House — roof layers, chimney, body, window, door, clock */
    5: (
      <g>
        <polygon points="32,4 54,24 10,24" fill={c} opacity={0.5} />
        <polygon points="32,8 50,24 14,24" fill={c} />
        <rect x="47" y="10" width="5" height="12" rx="1" fill={c} opacity={0.6} />
        <rect x="48" y="14" width="3" height="3" rx="0.5" fill={c} opacity={0.3} />
        <rect x="13" y="24" width="38" height="30" rx="4" fill={c} opacity={0.9} />
        <rect x="18" y="30" width="10" height="10" rx="1" fill={c} opacity={0.35} />
        <line x1="23" y1="30" x2="23" y2="40" stroke={c} strokeWidth="1" opacity={0.25} />
        <line x1="18" y1="35" x2="28" y2="35" stroke={c} strokeWidth="1" opacity={0.25} />
        <rect x="36" y="38" width="10" height="16" rx="2" fill={c} opacity={0.35} />
        <circle cx="36" cy="8" r="2.5" fill={c} opacity={0.45} />
        <rect x="23" y="48" width="18" height="2" rx="1" fill={c} opacity={0.25} />
      </g>
    ),
  };

  return (
    <div className={`${className} flex items-center justify-center shrink-0`}>
      <svg width="100%" height="100%" viewBox={`0 0 ${S} ${S}`} xmlns="http://www.w3.org/2000/svg">
        {shapes[shapeIndex] ?? shapes[0]}
      </svg>
    </div>
  );
}
