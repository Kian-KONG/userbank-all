export const MARKET_CODES = ['JP', 'KR', 'CN', 'TW', 'TH'] as const;

export type MarketCode = (typeof MARKET_CODES)[number];

export const MARKET_FLAGS: Record<MarketCode, string> = {
  JP: '🇯🇵',
  KR: '🇰🇷',
  CN: '🇨🇳',
  TW: '🇹🇼',
  TH: '🇹🇭',
};

export function isMarketCode(value: string): value is MarketCode {
  return (MARKET_CODES as readonly string[]).includes(value);
}

export function parsePersonaMarkets(raw: unknown): MarketCode[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<MarketCode>();
  const markets: MarketCode[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const code = entry.trim().toUpperCase();
    if (!isMarketCode(code) || seen.has(code)) continue;
    seen.add(code);
    markets.push(code);
  }
  return markets;
}
