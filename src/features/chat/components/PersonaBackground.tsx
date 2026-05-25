import { avatarColor } from '@/lib/avatar-utils';
import type { Persona } from '@/types/persona';

interface Props {
  persona: Persona;
}

export function PersonaBackground({ persona }: Props) {
  const color = avatarColor(persona.name);

  if (persona.avatar?.startsWith('emoji:')) {
    return (
      <div className="absolute inset-0 pointer-events-none">
        <div
          className="w-full h-full"
          style={{
            background: `radial-gradient(ellipse at 50% 0%, ${color}33 0%, transparent 70%)`,
          }}
        />
      </div>
    );
  }

  if (persona.avatar) {
    return (
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={persona.avatar}
          alt=""
          className="w-full h-full object-cover blur-3xl saturate-150 opacity-20 scale-110"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-background/30 to-background/80" />
      </div>
    );
  }

  return null;
}
