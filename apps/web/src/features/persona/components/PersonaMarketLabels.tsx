import { useTranslation } from 'react-i18next';
import { parsePersonaMarkets } from '@/lib/markets';
import { cn } from '@/lib/utils';
import type { Persona } from '@/types/persona';

interface Props {
  persona: Persona;
  className?: string;
}

export function PersonaMarketLabels({ persona, className }: Props) {
  const { t } = useTranslation();
  const markets = parsePersonaMarkets(persona.traits?.markets);
  if (markets.length === 0) return null;

  const labels = markets.map((code) => t(`persona.markets.${code}`));

  return (
    <p
      className={cn('w-full text-[11px] leading-snug text-muted-foreground', className)}
      aria-label={t('persona.markets.label')}
    >
      {labels.join(' · ')}
    </p>
  );
}
