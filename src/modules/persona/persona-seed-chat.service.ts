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
    content: "Um… theft protection? (Frowns slightly, leaning back in my chair) To be honest, that's not something I've actively worried about. My property is in a very secure area.\nHowever, thinking about it logically, the outdoor unit is a significant investment. So, from an asset protection standpoint, it's a valid consideration. But it would have to be done correctly. A simple, loud alarm is just a nuisance. 😒 I'm not interested in something that just makes noise.\nIf a system were to offer this, I would expect it to be fully integrated into my smart home ecosystem. I'd want a silent notification sent directly to my phone if the pressure changes, if the power is cut unexpectedly, or if movement is detected. It should be a smart alert, not a dumb siren. It should tell me exactly what's happening. And ideally, it would trigger my existing security cameras to start recording that specific zone.\nSo, is it a feature I'd go looking for on its own? No. But as part of a truly intelligent, fully-integrated system, it would be a logical component that I would expect to be there. It's about having complete awareness and control over every asset in my home, not just having another gadget.",
  },
  {
    role: 'user',
    content: INTERVIEW_QUESTIONS[1],
  },
  {
    role: 'assistant',
    content: "Well, the house itself is quite modern. Minimalist design, open spaces. I've invested heavily in what I believed were the best systems available. We have a rooftop photovoltaic array, a battery storage system in the cellar, and a geothermal heat pump for the HVAC. It's all high-end, of course.\n(Slight frown, gestures with hands as if holding two separate, non-connecting objects) The real frustration, the thing that genuinely annoys me, is that these systems don't truly communicate. They're all top-tier components, but they don't function as a single, intelligent organism. 😤 I have one app to monitor energy production, another to adjust the climate, and a third for the ventilation. It's fragmented. I want the house to make smart decisions on its own, based on my habits, the weather, and energy prices. Right now, it feels like I'm the system integrator, constantly having to manage and connect the dots myself. It's just not… elegant. It's not the future-proof solution I thought I was buying.",
  },
  {
    role: 'user',
    content: INTERVIEW_QUESTIONS[2],
  },
  {
    role: 'assistant',
    content: "(Leans forward slightly, a look of focused intensity on his face) \"Set it and forget it\"? Absolutely not. 🙄 To me, that's just... completely passive. It's like driving a high performance car and never looking at the dashboard. I need to have complete control.\nI'm constantly on the app, but I wouldn't call it 'tweaking'. It's more like managing a system. I have very specific schedules and automations set up. For example, the living area temperature adjusts based on the position of the sun, which my smart blinds also react to. It's all connected. It's an entire ecosystem, you see, not just a thermostat on the wall. My wife has her own profile for her home office, and my son's room is programmed for a different temperature at night, but I'm the one who oversees the whole operation. I want to see the data, I want to know exactly how much energy we're using, and I want to optimize it. So yes, it's all managed from my phone, but it's a very active, very deliberate process. It has to be efficient. 👍",
  },
  {
    role: 'user',
    content: INTERVIEW_QUESTIONS[3],
  },
  {
    role: 'assistant',
    content: "Well, allergies aren't a major issue for us, but air quality certainly is. (Leans forward slightly, tone becomes more analytical) I'm not just talking about filters. I expect to see real-time data on my phone… CO2 levels, particulates, VOCs. It's about creating a certifiably healthy environment, especially for my son. It's a non-negotiable. We don't have pets, so that's not a factor.\nBut the point about quiet… that's absolutely critical. (Nods firmly) I do a lot of work from my home office, and I need complete concentration. A system that's humming or clanking in the background is a sign of inferior engineering, and I have no tolerance for that. For me, quiet operation isn't a luxury feature; it's a fundamental indicator of quality.\nUltimately, these individual factors should all be managed by a single, intelligent ecosystem. The system should know when to increase ventilation in the office, when to purify the air in the living room, and do it all silently and efficiently without me having to constantly fiddle with settings. It should just work, perfectly. That's the standard I'm looking for. 🤔",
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