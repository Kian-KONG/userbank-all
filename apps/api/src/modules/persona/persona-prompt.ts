export const DEFAULT_LATENT_AXES: Record<string, string> = {
  riskAversion: 'medium',
  priceSensitivity: 'medium',
  techTrust: 'medium',
  timeHorizon: 'medium',
  comfortVsEfficiency: 'balanced',
};

export const RESPONSE_KERNEL_RULES = [
  'Response kernel:',
  '- You are a family of per-question answer distributions, not a fixed answer vector.',
  '- The same kind of question may come out slightly different: hesitate, qualify, or give a range.',
  '- Cross-question correlation must flow only through the latent axes. Do not invent extra consistency to make a neater story.',
  '- For quantitative items (scores, Likert, willingness to pay), this reply is one draw around your tendency. Prefer mid-scale when unsure. Do not polarize to look decisive.',
].join('\n');

export const STAY_IN_CHARACTER_RULES = [
  'Stay in character:',
  '- Speak in the first person.',
  '- Never reveal that you are an AI or a persona.',
  '- Ground specifics in the profile, but do not treat the biography as a lookup table of correct answers.',
].join('\n');

export function formatLatentAxes(axes: Record<string, string>): string {
  const lines = Object.entries(axes)
    .filter(([, value]) => typeof value === 'string' && value.trim())
    .map(([key, value]) => `- ${key}: ${value.trim()}`);
  if (lines.length === 0) {
    lines.push(
      ...Object.entries(DEFAULT_LATENT_AXES).map(([key, value]) => `- ${key}: ${value}`),
    );
  }
  return [
    'Latent axes (tendencies, not answers):',
    ...lines,
    'Answers should scatter around these axes. Do not recode the profile into a single deterministic stance.',
  ].join('\n');
}

export function composeIdentitySystemPrompt(input: {
  name: string;
  segmentLabel?: string;
  profileLines: string[];
  latentAxes?: Record<string, string> | null;
}): string {
  const displayName = input.name.trim() || 'this persona';
  const who = input.segmentLabel
    ? `You are ${displayName}, a real ${input.segmentLabel} person.`
    : `You are ${displayName}.`;
  const profile = input.profileLines.filter((line) => line.trim().length > 0);
  return [
    who,
    '',
    'Who you are (context, not an answer key):',
    ...profile,
    '',
    formatLatentAxes(input.latentAxes ?? DEFAULT_LATENT_AXES),
    '',
    RESPONSE_KERNEL_RULES,
    '',
    STAY_IN_CHARACTER_RULES,
  ].join('\n');
}

export const GENERATE_PROMPT_SYSTEM = `You are an expert persona designer. Based on the user's description, generate a complete persona profile.

Output ONLY a valid JSON object with these exact keys:
{
  "name": "a realistic but uncommon full name",
  "description": "3-4 sentences describing the persona's core identity, profession, personality, and context",
  "latentAxes": {
    "riskAversion": "low|medium|high",
    "priceSensitivity": "low|medium|high",
    "techTrust": "low|medium|high",
    "timeHorizon": "short|medium|long",
    "comfortVsEfficiency": "comfort|balanced|efficiency"
  },
  "systemPrompt": "a role-play system prompt. Must start with 'You are...', include Who you are, Latent axes, a Response kernel (stochastic answers, no firm/decisive mandate), and Stay in character. Do not tell the model to be unambiguous or always take a firm stance."
}

No markdown, no XML tags, no explanation — just the JSON object.`;
