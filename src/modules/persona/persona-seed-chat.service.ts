import type { Persona } from './persona.service.js';

export interface SeedChatMessage {
  role: 'user' | 'assistant';
  content: string;
  /** Base seed persona id — required on group assistant messages. */
  personaId?: string;
}

export interface SeedPersonaConversation {
  id: string;
  messages: SeedChatMessage[];
}

export interface SeedPersonaChatsFile {
  personas: Record<string, {
    conversations: SeedPersonaConversation[];
  }>;
}

export interface PersonaSeedConversation {
  id: string;
  source: 'real' | 'seed';
  messages: SeedChatMessage[];
}

export interface PersonaSeedChat {
  source: 'real' | 'seed';
  messages: SeedChatMessage[];
}

const SEED_CONVERSATION_TITLE_MAX = 80;

/** Use the latest user question as the seed interview conversation title. */
export function deriveSeedConversationTitle(messages: SeedChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role !== 'user') continue;

    const normalized = message.content.replace(/\s+/g, ' ').trim();
    if (!normalized) continue;

    return normalized.length <= SEED_CONVERSATION_TITLE_MAX
      ? normalized
      : normalized.slice(0, SEED_CONVERSATION_TITLE_MAX);
  }

  return '';
}

export function buildSeedConversationId(personaId: string, conversationKey: string): string {
  return conversationKey === 'default'
    ? `${personaId}::seed-chat`
    : `${personaId}::seed-chat::${conversationKey}`;
}

export interface SeedGroupConversation {
  id: string;
  messages: SeedChatMessage[];
}

export interface SeedGroupChat {
  id: string;
  personaIds: string[];
  styleId?: 'interview_b2b' | 'interview_b2c';
  conversations: SeedGroupConversation[];
}

export interface SeedGroupChatsFile {
  groups: SeedGroupChat[];
}

export function buildSeedGroupConversationId(
  orgId: string,
  groupKey: string,
  conversationKey: string,
): string {
  return `${orgId}::seed-group-chat::${groupKey}::${conversationKey}`;
}

export function parseSeedGroupChatsFile(raw: string): SeedGroupChatsFile | null {
  try {
    const data = JSON.parse(raw) as SeedGroupChatsFile;
    if (!Array.isArray(data.groups)) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export function parseSeedPersonaChatsFile(raw: string): SeedPersonaChatsFile | null {
  try {
    const data = JSON.parse(raw) as SeedPersonaChatsFile;
    if (!data.personas || typeof data.personas !== 'object') {
      return null;
    }
    return data;
  } catch {
    return null;
  }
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

export function resolveSeedConversationsForPersona(
  persona: Persona,
  seedChats?: SeedPersonaChatsFile | null,
): PersonaSeedConversation[] | null {
  if (persona.source !== 'seed') {
    return null;
  }

  const baseId = toBaseSeedId(persona.id);
  if (baseId === 'seed-b2c-alexander-schmidt') {
    return [{ id: 'default', source: 'real', messages: ALEXANDER_REAL_SEED_CHAT }];
  }

  const entry = seedChats?.personas?.[baseId];
  if (!entry?.conversations?.length) {
    return null;
  }

  return entry.conversations
    .filter((conversation) => conversation.id && conversation.messages?.length)
    .map((conversation) => ({
      id: conversation.id,
      source: 'seed' as const,
      messages: conversation.messages,
    }));
}

/** Returns the primary seed conversation for API preview endpoints. */
export function buildSeedChatForPersona(
  persona: Persona,
  seedChats?: SeedPersonaChatsFile | null,
): PersonaSeedChat | null {
  const conversations = resolveSeedConversationsForPersona(persona, seedChats);
  if (!conversations?.length) {
    return null;
  }

  const primary = conversations[0];
  return {
    source: primary.source,
    messages: primary.messages,
  };
}

/** Anchor for seed chat timestamps — Alexander Schmidt's most recent chat lands on this day. */
export const SEED_CHAT_ANCHOR_DATE = new Date('2026-06-10T14:00:00.000Z');

/** Days before {@link SEED_CHAT_ANCHOR_DATE} for each persona's newest conversation. */
const PERSONA_CHAT_DAY_OFFSETS: Record<string, number> = {
  'seed-b2c-alexander-schmidt': 0,
  'seed-b2c-thomas-wagner': 11,
  'seed-b2c-julia-fischer': 8,
  'seed-b2c-nadine-huber': 5,
  'seed-b2c-felix-weber': 13,
  'seed-b2b-dealer-john': 7,
  'seed-b2b-installer-paul': 4,
  'seed-b2b-designer-liu': 10,
};

const GROUP_CHAT_DAY_OFFSETS: Record<string, number> = {
  'b2b-hvac-delivery-panel': 3,
};

function hashSeedKey(key: string): number {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = ((hash << 5) - hash + key.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function daysBeforeAnchor(key: string, offsets: Record<string, number>): number {
  if (key in offsets) {
    return offsets[key];
  }
  return 1 + (hashSeedKey(key) % 12);
}

export function toBaseSeedId(scopedId: string): string {
  const separator = '::';
  if (!scopedId.includes(separator)) {
    return scopedId;
  }

  const parts = scopedId.split(separator);
  return parts[parts.length - 1] || scopedId;
}

export function resolveSeedPersonaConversationBaseTime(
  scopedPersonaId: string,
  anchor: Date = SEED_CHAT_ANCHOR_DATE,
): Date {
  const basePersonaId = toBaseSeedId(scopedPersonaId);
  const daysAgo = daysBeforeAnchor(basePersonaId, PERSONA_CHAT_DAY_OFFSETS);
  const time = new Date(anchor);
  time.setUTCDate(time.getUTCDate() - daysAgo);
  time.setUTCHours(9 + (hashSeedKey(basePersonaId) % 9), 15 + (hashSeedKey(basePersonaId) % 45), 0, 0);
  return time;
}

export function resolveSeedGroupConversationBaseTime(
  groupKey: string,
  anchor: Date = SEED_CHAT_ANCHOR_DATE,
): Date {
  const daysAgo = daysBeforeAnchor(groupKey, GROUP_CHAT_DAY_OFFSETS);
  const time = new Date(anchor);
  time.setUTCDate(time.getUTCDate() - daysAgo);
  time.setUTCHours(11 + (hashSeedKey(groupKey) % 6), 20 + (hashSeedKey(groupKey) % 40), 0, 0);
  return time;
}

/** Older conversations within a persona/group track are spaced a few days apart. */
export function resolveSeedConversationTime(baseTime: Date, conversationIndex: number): Date {
  const daysBack = conversationIndex * (2 + (conversationIndex % 2));
  const time = new Date(baseTime);
  time.setUTCDate(time.getUTCDate() - daysBack);
  return time;
}

export function resolveSeedMessageTime(conversationTime: Date, messageIndex: number): Date {
  return new Date(conversationTime.getTime() + messageIndex * 4 * 60_000);
}
