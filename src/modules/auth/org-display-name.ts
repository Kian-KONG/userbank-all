export function pickOrgDisplayName(input: {
  seedLabel?: string | null;
  logtoName?: string | null;
}): string | null {
  const seed = input.seedLabel?.trim();
  if (seed) return seed;
  const logto = input.logtoName?.trim();
  return logto || null;
}
