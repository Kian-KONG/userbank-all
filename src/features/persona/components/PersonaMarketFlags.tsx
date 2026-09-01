import { useTranslation } from 'react-i18next';
import { MARKET_FLAGS, parsePersonaMarkets } from '@/lib/markets';
import { cn } from '@/lib/utils';
import type { Persona } from '@/types/persona';

interface Props {
  persona: Persona;
  className?: string;
}

export function PersonaMarketFlags({ persona, className }: Props) {
  const { t } = useTranslation();
  const markets = parsePersonaMarkets(persona.traits?.markets);
  if (markets.length === 0) return null;

  return (
    <ul
      className={cn('m-0 flex list-none flex-wrap items-center justify-center gap-1 p-0', className)}
      aria-label={t('persona.markets.label')}
    >
      {markets.map((code) => {
        const label = t(`persona.markets.${code}`);
        return (
          <li key={code} className="list-none leading-none">
            <span
              className="inline-block text-[18px] leading-none"
              title={label}
              aria-label={label}
              role="img"
            >
              {MARKET_FLAGS[code]}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
