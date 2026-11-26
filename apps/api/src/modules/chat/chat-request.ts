export function parseRequestedPersonaIds(body: Record<string, unknown>): string[] {
  if (Array.isArray(body.personaIds)) {
    return body.personaIds.filter((id): id is string => typeof id === 'string' && Boolean(id));
  }
  if (typeof body.personaId === 'string' && body.personaId) {
    return [body.personaId];
  }
  return [];
}

export function requiredSegmentForStyle(styleId: string | undefined): 'B2B' | 'B2C' | null {
  if (styleId === 'interview_b2b') return 'B2B';
  if (styleId === 'interview_b2c') return 'B2C';
  return null;
}

export function validatePersonaSegment(
  segment: string | undefined,
  requiredSegment: 'B2B' | 'B2C',
): boolean {
  if (!segment) return true;
  return segment === requiredSegment;
}
