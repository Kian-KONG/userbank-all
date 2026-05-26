import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { avatarColor, avatarInitials } from '@/lib/avatar-utils';
import type { Persona } from '@/types/persona';

interface Props {
  persona: Persona;
  size?: 'sm' | 'md' | 'lg';
}

const sizeMap = {
  sm: { container: 'h-10 w-10', emoji: 'h-10 w-10 text-xl', avatar: 'h-10 w-10' },
  md: { container: 'h-20 w-20', emoji: 'h-16 w-16 text-4xl', avatar: 'h-20 w-20' },
  lg: { container: 'h-24 w-24', emoji: 'h-20 w-20 text-5xl', avatar: 'h-24 w-24' },
} as const;

export function PersonaAvatar({ persona, size = 'md' }: Props) {
  const color = avatarColor(persona.name);
  const initials = avatarInitials(persona.name);
  const s = sizeMap[size];

  if (persona.avatar?.startsWith('emoji:')) {
    return (
      <div className={`${s.emoji} flex items-center justify-center rounded-xl bg-muted/50 shrink-0`}>
        {persona.avatar.slice(6)}
      </div>
    );
  }

  return (
    <Avatar className={`${s.avatar} ring-2 ring-border shrink-0`}>
      {persona.avatar ? (
        <AvatarImage src={persona.avatar} alt={persona.name} />
      ) : null}
      <AvatarFallback className={size === 'sm' ? 'text-xs' : size === 'lg' ? 'text-2xl' : 'text-lg'} style={{ backgroundColor: color, color: '#fff' }}>
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}
