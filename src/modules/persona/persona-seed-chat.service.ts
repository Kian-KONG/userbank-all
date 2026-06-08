import type { Persona } from './persona.service.js';

export interface SeedChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface PersonaSeedChat {
  source: 'real' | 'generated';
  messages: SeedChatMessage[];
}

const INTERVIEW_QUESTIONS = [
  'What do you think about a theft-protection feature for your heat pump outdoor unit?',
  'Could you briefly describe your current setup? What is the one thing that frustrates you the most about it?',
  "How does your family typically interact with the temperature in your home? Are you the 'set it and forget it' type, or do you like tweaking things from your phone?",
  'Beyond just temperature, are there any specific lifestyle factors we should consider? For example, allergies, pets, or someone working from home needing absolute quiet?',
] as const;

const ALEXANDER_REAL_SEED_CHAT: SeedChatMessage[] = [
  {
    role: 'user',
    content: INTERVIEW_QUESTIONS[0],
  },
  {
    role: 'assistant',
    content: "Theft protection is not my first concern because the neighborhood is secure. But the outdoor unit is still a high-value asset, so protection is logically necessary if it is done properly. I am not interested in a loud siren. I want intelligent and silent alerts in my smart-home system: pressure anomaly, unexpected power cut, or movement detection, each with a clear reason code. Ideally it should also trigger my existing security cameras to record that exact zone. I would not buy this as a standalone gadget, but I do expect it as part of a fully integrated and intelligent platform.",
  },
  {
    role: 'user',
    content: INTERVIEW_QUESTIONS[1],
  },
  {
    role: 'assistant',
    content: 'My home is modern and technically advanced: rooftop photovoltaic panels, cellar battery storage, and a geothermal heat pump. The frustration is fragmentation. Each subsystem has its own app and operating logic, so I end up acting as the manual integrator. I want one intelligent control layer that can coordinate climate, energy production, storage, and ventilation based on weather, pricing, and household habits. Right now the experience is functional but not elegant.',
  },
  {
    role: 'user',
    content: INTERVIEW_QUESTIONS[2],
  },
  {
    role: 'assistant',
    content: "We are active managers, not passive users. I continuously optimize schedules and automations from my phone, and different family members have different thermal profiles. Living zones, office space, and my son's room run on separate logic. I monitor energy and comfort metrics closely and adjust settings deliberately to keep the system efficient. For me this is not random tweaking; it is precision control.",
  },
  {
    role: 'user',
    content: INTERVIEW_QUESTIONS[3],
  },
  {
    role: 'assistant',
    content: 'Air quality and acoustic comfort are both critical. We track CO2, particulates, and VOCs because a healthy indoor environment is non-negotiable. We do not have pets, and allergies are not the main issue. Quiet operation is essential because I work from a home office and need concentration. I expect the system to adapt automatically, increase ventilation where needed, purify where needed, and do so silently. The standard is a single intelligent ecosystem that works in the background with precision.',
  },
];

export function buildSeedChatForPersona(persona: Persona): PersonaSeedChat | null {
  if (persona.source !== 'seed') {
    return null;
  }

  const baseId = toBaseSeedId(persona.id);
  if (baseId === 'seed-b2c-alexander-schmidt') {
    return { source: 'real', messages: ALEXANDER_REAL_SEED_CHAT };
  }

  return {
    source: 'generated',
    messages: buildGeneratedSeedChat(persona),
  };
}

function buildGeneratedSeedChat(persona: Persona): SeedChatMessage[] {
  const traits = persona.traits ?? {};
  const context = persona.context ?? {};
  const category = asString(traits.category) || 'pragmatic buyer';
  const usage = asString(traits.usageBehavior) || 'I want transparent control and reliable automation.';
  const needs = asString(traits.needs) || 'I need clear value, low friction, and long-term reliability.';
  const pain = asString(traits.problems) || 'My biggest issue is disconnected systems and unclear ownership.';
  const personality = asString(traits.personality) || 'I am analytical and decision-oriented.';
  const location = asString(traits.location) || 'my city';
  const locale = asString(context.locale) || 'en';

  const answer1 = [
    `As a ${category} persona, I see theft-protection as risk management rather than a headline feature.`,
    'A noisy siren is not useful to me.',
    'I expect silent and structured alerts to my phone with concrete triggers such as pressure anomalies, power cut events, and movement around the outdoor unit.',
    'If the system can also trigger camera recording and tag the incident automatically, it becomes genuinely valuable.',
  ].join(' ');

  const answer2 = [
    `My setup in ${location} is modern, but the control experience is still fragmented.`,
    pain,
    'I want one orchestrated control layer that coordinates climate, energy, and ventilation decisions without manual app-hopping.',
    'The current architecture works, but it lacks elegance and unified intelligence.',
  ].join(' ');

  const answer3 = [
    'We do not use a static set-and-forget model.',
    usage,
    personality,
    'I expect profile-based control for different rooms and family members, with phone-based oversight and measurable efficiency outcomes.',
  ].join(' ');

  const answer4 = [
    'Beyond temperature, indoor air quality and acoustic comfort are key decision factors.',
    'I expect real-time visibility for CO2, particulates, and VOC trends, plus automation that acts quietly in the background.',
    needs,
    `This should all feel native in a single ecosystem (${locale}) rather than another standalone add-on.`,
  ].join(' ');

  return [
    { role: 'user', content: INTERVIEW_QUESTIONS[0] },
    { role: 'assistant', content: answer1 },
    { role: 'user', content: INTERVIEW_QUESTIONS[1] },
    { role: 'assistant', content: answer2 },
    { role: 'user', content: INTERVIEW_QUESTIONS[2] },
    { role: 'assistant', content: answer3 },
    { role: 'user', content: INTERVIEW_QUESTIONS[3] },
    { role: 'assistant', content: answer4 },
  ];
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function toBaseSeedId(scopedId: string): string {
  const separator = '::';
  if (!scopedId.includes(separator)) {
    return scopedId;
  }

  const parts = scopedId.split(separator);
  return parts[parts.length - 1] || scopedId;
}