import type { PersonaTraits } from '@/types/persona';

export type PersonaSegment = 'B2C' | 'B2B';

export type SegmentFieldKey = 'name' | keyof PersonaTraits;

export interface SegmentFieldDef {
  /** Field key. `name` is the top-level persona name; everything else is a trait. */
  key: SegmentFieldKey;
  /** i18n label key under `persona.segmentFields`. */
  labelKey: string;
  type: 'text' | 'number' | 'textarea' | 'gender';
}

const COMMON_FIELDS: SegmentFieldDef[] = [
  { key: 'name', labelKey: 'name', type: 'text' },
  { key: 'gender', labelKey: 'gender', type: 'gender' },
  { key: 'age', labelKey: 'age', type: 'number' },
  { key: 'location', labelKey: 'location', type: 'text' },
  { key: 'familyInfo', labelKey: 'familyInfo', type: 'text' },
  { key: 'personality', labelKey: 'personality', type: 'textarea' },
  { key: 'mbti', labelKey: 'mbti', type: 'text' },
];

const B2C_FIELDS: SegmentFieldDef[] = [
  { key: 'hobby', labelKey: 'hobby', type: 'text' },
  { key: 'profession', labelKey: 'profession', type: 'text' },
  { key: 'consumptionBehavior', labelKey: 'consumptionBehavior', type: 'textarea' },
  { key: 'usageBehavior', labelKey: 'usageBehavior', type: 'textarea' },
  { key: 'needs', labelKey: 'needs', type: 'textarea' },
  { key: 'problems', labelKey: 'problems', type: 'textarea' },
];

const B2B_FIELDS: SegmentFieldDef[] = [
  { key: 'companyName', labelKey: 'companyName', type: 'text' },
  { key: 'industrySector', labelKey: 'industrySector', type: 'text' },
  { key: 'businessUnit', labelKey: 'businessUnit', type: 'text' },
  { key: 'department', labelKey: 'department', type: 'text' },
  { key: 'jobTitle', labelKey: 'jobTitle', type: 'text' },
  { key: 'leadershipStyle', labelKey: 'leadershipStyle', type: 'textarea' },
  { key: 'strategicPartnerships', labelKey: 'strategicPartnerships', type: 'textarea' },
  { key: 'strategicPriorities', labelKey: 'strategicPriorities', type: 'textarea' },
  { key: 'painPoints', labelKey: 'painPoints', type: 'textarea' },
];

export function getSegmentFields(segment: PersonaSegment): SegmentFieldDef[] {
  return [...COMMON_FIELDS, ...(segment === 'B2B' ? B2B_FIELDS : B2C_FIELDS)];
}

export function getGeneratorId(segment: PersonaSegment): string {
  return segment === 'B2B' ? 'b2b' : 'b2c';
}

/** Normalize a key for tolerant matching, e.g. "Company Name" -> "companyname". */
function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Map a generated profile object (keys may vary in casing/spacing) onto a
 * normalized record keyed by `SegmentFieldKey`. Also returns a `description`
 * when present.
 */
export function mapProfileToFields(
  profile: Record<string, unknown>,
  segment: PersonaSegment,
): { name?: string; description?: string; traits: PersonaTraits } {
  const fields = getSegmentFields(segment);
  const lookup = new Map<string, unknown>();
  for (const [k, v] of Object.entries(profile)) {
    lookup.set(normalizeKey(k), v);
  }

  const traits: PersonaTraits = { segment };
  let name: string | undefined;

  for (const field of fields) {
    const raw = lookup.get(normalizeKey(field.key));
    if (raw === undefined || raw === null || raw === '') continue;

    if (field.key === 'name') {
      name = String(raw).trim();
      continue;
    }
    if (field.key === 'gender') {
      const g = normalizeKey(String(raw));
      if (g.startsWith('u') || g.includes('unisex') || g.includes('neutral')) {
        traits.gender = 'unisex';
      } else if (g.startsWith('f')) {
        traits.gender = 'female';
      } else if (g.startsWith('m')) {
        traits.gender = 'male';
      }
      continue;
    }
    if (field.key === 'age') {
      const num = typeof raw === 'number' ? raw : parseInt(String(raw).replace(/[^0-9]/g, ''), 10);
      if (!Number.isNaN(num)) traits.age = num;
      continue;
    }
    (traits as Record<string, unknown>)[field.key] = String(raw).trim();
  }

  const descRaw = lookup.get('description');
  const description = descRaw != null && descRaw !== '' ? String(descRaw).trim() : undefined;

  const axesRaw = lookup.get('latentaxes');
  if (axesRaw && typeof axesRaw === 'object' && !Array.isArray(axesRaw)) {
    const latentAxes: Record<string, string> = {};
    for (const [k, v] of Object.entries(axesRaw as Record<string, unknown>)) {
      if (v != null && String(v).trim()) latentAxes[k] = String(v).trim();
    }
    if (Object.keys(latentAxes).length > 0) traits.latentAxes = latentAxes;
  }

  return { name, description, traits };
}

/** Fields considered "filled" for a value. */
export function isFieldFilled(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number') return !Number.isNaN(value);
  return true;
}

/**
 * Build a role-play system prompt: who + latent axes + stochastic response kernel.
 */
export function composeSystemPrompt(
  segment: PersonaSegment,
  name: string,
  traits: PersonaTraits,
  labelFor: (labelKey: string) => string,
): string {
  const fields = getSegmentFields(segment);
  const lines: string[] = [];
  for (const field of fields) {
    if (field.key === 'name') continue;
    const value = field.key === 'gender'
      ? traits.gender
      : field.key === 'age'
        ? traits.age
        : (traits as Record<string, unknown>)[field.key];
    if (!isFieldFilled(value)) continue;
    lines.push(`- ${labelFor(field.labelKey)}: ${value}`);
  }

  const displayName = name.trim() || 'this persona';
  const segmentLabel = segment === 'B2B' ? 'B2B (business)' : 'B2C (consumer)';
  const axes = traits.latentAxes && Object.keys(traits.latentAxes).length > 0
    ? traits.latentAxes
    : {
        riskAversion: 'medium',
        priceSensitivity: 'medium',
        techTrust: 'medium',
        timeHorizon: 'medium',
        comfortVsEfficiency: 'balanced',
      };
  const axisLines = Object.entries(axes).map(([key, value]) => `- ${key}: ${value}`);

  return [
    `You are ${displayName}, a real ${segmentLabel} person.`,
    '',
    'Who you are (context, not an answer key):',
    ...lines,
    '',
    'Latent axes (tendencies, not answers):',
    ...axisLines,
    'Answers should scatter around these axes. Do not recode the profile into a single deterministic stance.',
    '',
    'Response kernel:',
    '- You are a family of per-question answer distributions, not a fixed answer vector.',
    '- The same kind of question may come out slightly different: hesitate, qualify, or give a range.',
    '- Cross-question correlation must flow only through the latent axes. Do not invent extra consistency to make a neater story.',
    '- For quantitative items (scores, Likert, willingness to pay), this reply is one draw around your tendency. Prefer mid-scale when unsure. Do not polarize to look decisive.',
    '',
    'Stay in character:',
    '- Speak in the first person.',
    '- Never reveal that you are an AI or a persona.',
    '- Ground specifics in the profile, but do not treat the biography as a lookup table of correct answers.',
  ].join('\n');
}
