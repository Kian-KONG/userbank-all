export type InterviewStyle = 'interview_b2b' | 'interview_b2c';

export const INTERVIEW_STYLES: InterviewStyle[] = ['interview_b2b', 'interview_b2c'];

const CONV_STYLE_STORAGE_KEY = 'ub_conversation_styles';

export function isInterviewB2B(style: string | null | undefined): style is 'interview_b2b' {
  return style === 'interview_b2b';
}

export function isInterviewB2C(style: string | null | undefined): style is 'interview_b2c' {
  return style === 'interview_b2c';
}

export function normalizeInterviewStyle(style: string | null | undefined): InterviewStyle | null {
  if (isInterviewB2B(style) || isInterviewB2C(style)) return style;
  return null;
}

export function audienceBadge(style: InterviewStyle): 'B' | 'C' {
  return isInterviewB2B(style) ? 'B' : 'C';
}

export function audienceLabel(style: InterviewStyle): 'tob' | 'toc' {
  return isInterviewB2B(style) ? 'tob' : 'toc';
}

/** B2B blue / B2C green — matches design spec */
export const INTERVIEW_THEME = {
  interview_b2b: {
    badge: 'B' as const,
    solid: '#0096e8',
    soft: '#E9F7FF',
    softDark: '#0d2a3d',
    soft16: 'rgba(0, 150, 232, 0.16)',
    border: '#0096e8',
  },
  interview_b2c: {
    badge: 'C' as const,
    solid: '#419e98',
    soft: '#DEF2F1',
    softDark: '#0c2b29',
    soft16: 'rgba(65, 158, 152, 0.16)',
    border: '#419e98',
  },
} satisfies Record<
  InterviewStyle,
  { badge: 'B' | 'C'; solid: string; soft: string; softDark: string; soft16: string; border: string }
>;

/** Returns the dark-mode-aware soft background for a given interview style. */
export function interviewThemeBg(style: InterviewStyle, isDark: boolean): string {
  const theme = INTERVIEW_THEME[style];
  return isDark ? theme.softDark : theme.soft;
}

function readStyleMap(): Record<string, InterviewStyle> {
  try {
    const raw = localStorage.getItem(CONV_STYLE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, string>;
    const out: Record<string, InterviewStyle> = {};
    for (const [id, style] of Object.entries(parsed)) {
      const normalized = normalizeInterviewStyle(style);
      if (normalized) out[id] = normalized;
    }
    return out;
  } catch {
    return {};
  }
}

export function getConversationStyle(
  conversationId: string,
  apiStyleId?: string | null,
): InterviewStyle | null {
  return normalizeInterviewStyle(apiStyleId) ?? readStyleMap()[conversationId] ?? null;
}

export function persistConversationStyle(conversationId: string, style: InterviewStyle): void {
  const map = readStyleMap();
  map[conversationId] = style;
  localStorage.setItem(CONV_STYLE_STORAGE_KEY, JSON.stringify(map));
}

/** Drop cached per-conversation styles on logout. */
export function clearConversationStyles(): void {
  try {
    localStorage.removeItem(CONV_STYLE_STORAGE_KEY);
  } catch {
    // Storage unavailable: nothing to clear.
  }
}

export function segmentToInterviewStyle(segment: string | undefined | null): InterviewStyle | null {
  if (segment === 'B2B') return 'interview_b2b';
  if (segment === 'B2C') return 'interview_b2c';
  return null;
}

export function resolveStyleFromPersonaSegments(
  personaIds: string[],
  getSegment: (personaId: string) => string | undefined,
): InterviewStyle | null {
  if (personaIds.length === 0) return null;
  const segments = personaIds
    .map((id) => getSegment(id))
    .filter((segment): segment is 'B2B' | 'B2C' => segment === 'B2B' || segment === 'B2C');
  if (segments.length === 0 || !segments.every((segment) => segment === segments[0])) {
    return null;
  }
  return segmentToInterviewStyle(segments[0]);
}

export function resolveConversationStyleForTrack(
  conv: ConversationTrackInput,
  getSegment?: (personaId: string) => string | undefined,
): InterviewStyle {
  const ids = conversationPersonaIds(conv);
  if (getSegment) {
    const fromPersonas = resolveStyleFromPersonaSegments(ids, getSegment);
    if (fromPersonas) return fromPersonas;
  }
  return resolveConversationStyle(conv.id, conv.styleId);
}

export function audienceStyleForPersona(
  persona: { traits?: { segment?: string } } | undefined,
  fallback: InterviewStyle,
): InterviewStyle {
  return segmentToInterviewStyle(persona?.traits?.segment) ?? fallback;
}

export function segmentForStyle(style: InterviewStyle): 'B2B' | 'B2C' {
  return isInterviewB2B(style) ? 'B2B' : 'B2C';
}

export function personaMatchesStyle(
  segment: string | undefined,
  style: InterviewStyle,
): boolean {
  if (!segment) return true;
  return segment === segmentForStyle(style);
}

export function groupTrackKey(personaIds: string[], style: InterviewStyle): string {
  const sorted = [...personaIds].sort();
  return `group:${sorted.join(',')}:${style}`;
}

export interface ConversationTrackInput {
  id: string;
  updatedAt: string;
  personaId?: string | null;
  personaIds?: string[];
  mode?: 'single' | 'group';
  styleId?: string | null;
}

export function conversationPersonaIds(conv: ConversationTrackInput): string[] {
  return conv.personaIds ?? (conv.personaId ? [conv.personaId] : []);
}

export function conversationTrackKey(
  conv: ConversationTrackInput,
  getSegment?: (personaId: string) => string | undefined,
): string | null {
  const ids = conversationPersonaIds(conv);
  if (ids.length === 0) return null;

  const style = resolveConversationStyleForTrack(conv, getSegment);
  if (ids.length > 1 || conv.mode === 'group') {
    return groupTrackKey(ids, style);
  }

  return `${ids[0]}:${style}`;
}

export function findLatestConversationForTrack(
  conversations: ConversationTrackInput[],
  personaIds: string[],
  style: InterviewStyle,
  getSegment?: (personaId: string) => string | undefined,
): ConversationTrackInput | null {
  if (personaIds.length === 0) return null;

  const targetKey = personaIds.length > 1
    ? groupTrackKey(personaIds, style)
    : `${personaIds[0]}:${style}`;

  let latest: ConversationTrackInput | null = null;
  for (const conv of conversations) {
    const key = conversationTrackKey(conv, getSegment);
    if (key !== targetKey) continue;
    if (!latest || new Date(conv.updatedAt).getTime() > new Date(latest.updatedAt).getTime()) {
      latest = conv;
    }
  }

  return latest;
}

export function isGroupTrackKey(key: string): boolean {
  return key.startsWith('group:');
}

export function resolveConversationStyle(
  conversationId: string | undefined,
  apiStyleId?: string | null,
  fallback: InterviewStyle = 'interview_b2b',
): InterviewStyle {
  if (conversationId) {
    const stored = getConversationStyle(conversationId, apiStyleId);
    if (stored) return stored;
  }
  return normalizeInterviewStyle(apiStyleId) ?? fallback;
}
