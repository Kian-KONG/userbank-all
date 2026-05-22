import type { Persona } from '../../../types/persona';
import { cn } from '../../../lib/utils';

interface Props {
  persona: Persona;
  onClick: () => void;
}

function emojiFromAvatar(avatar?: string): string {
  if (avatar?.startsWith('emoji:')) return avatar.slice(6);
  return '🤖';
}

export function PersonaPoolCard({ persona, onClick }: Props) {
  const emoji = emojiFromAvatar(persona.avatar);

  return (
    <button
      onClick={onClick}
      className={cn(
        'group relative flex flex-col items-center p-5 rounded-2xl transition-all duration-300',
        'bg-card border border-border hover:border-primary/30',
        'hover:shadow-lg hover:-translate-y-1',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      )}
    >
      <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-xl bg-muted/50 text-4xl transition-transform duration-300 group-hover:scale-110">
        {emoji}
      </div>

      <h3 className="text-sm font-semibold text-foreground truncate max-w-full">
        {persona.name}
      </h3>

      {persona.description && (
        <p className="mt-1 text-xs text-muted-foreground line-clamp-2 text-center">
          {persona.description}
        </p>
      )}

      <span className="mt-3 text-xs font-medium text-primary opacity-0 group-hover:opacity-100 transition-opacity duration-200">
        Start Chat →
      </span>
    </button>
  );
}
