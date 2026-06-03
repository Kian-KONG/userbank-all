import type { Persona } from '@/types/persona';
import { PersonaAvatar } from '@/components/PersonaAvatar';

interface Props {
  persona: Persona;
  label: string;
  onClick: () => void;
}

export function NorthStarCard({ persona, label, onClick }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-3 p-2 rounded-md transition-colors hover:bg-sidebar-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <PersonaAvatar persona={persona} size="lg" />
      <span className="text-sm font-semibold text-foreground">{label}</span>
    </button>
  );
}
