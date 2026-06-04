/**
 * Persona Distillation Skill
 *
 * Analyzes conversation history to extract user characteristics
 * and generate/update a persona profile.
 *
 * Pipeline: load messages → distill with LLM → parse → generate/update persona
 */
import { getMessages } from '../chat/context.js';
import { getPersona, createPersona, updatePersona } from '../persona/persona.service.js';
import { completeJson } from '../chat/llm.client.js';
import type { LLMMessage } from '../chat/types.js';
import { registerSkill, type Skill } from './registry.js';

// ─── Types ───

export interface DistillInput {
  /** Conversation to analyze */
  conversationId: string;
  /** Organization scope for generated persona ownership */
  groupId: string;
  /** Existing persona to update (if any) */
  personaId?: string;
  /** Optional name for auto-created persona */
  personaName?: string;
}

export interface DistillOutput {
  personaId: string;
  personaName: string;
  extracted: {
    identity: string;
    expertise: string[];
    preferences: string[];
    goals: string[];
    style: string;
  };
  systemPrompt: string;
  messageCount: number;
}

// ─── Distillation prompt ───

const DISTILL_PROMPT = `You are a persona analyst. Analyze the following conversation history and extract the user's characteristics. Return ONLY valid JSON with this exact structure:

{
  "identity": "who the user is (role, background)",
  "expertise": ["domain1", "domain2"],
  "preferences": ["pref1", "pref2"],
  "goals": ["goal1", "goal2"],
  "style": "communication style preference (concise/detailed/technical/casual)"
}

Rules:
- identity: 1-2 sentences max
- expertise: list specific domains they know about
- preferences: how they like information presented
- goals: what they're trying to accomplish
- style: one word from (concise, detailed, technical, casual, mixed)
- If unclear, use empty arrays/strings, don't guess
- No markdown, no explanation, just the JSON object`;

// ─── Prompt builder ───

const BUILD_PROMPT = `Generate a system prompt for an AI assistant based on this user profile:

Identity: {identity}
Expertise: {expertise}
Preferences: {preferences}
Goals: {goals}
Style: {style}

Create a concise system prompt (max 200 words) that:
1. Addresses the user by their role/identity
2. Adapts tone to their communication style
3. References their expertise domains when relevant
4. Prioritizes information format based on their preferences
5. Keeps their goals in mind

Return ONLY the system prompt text, no JSON, no markdown.`;

// ─── Skill implementation ───

async function distillPersona(input: DistillInput): Promise<DistillOutput> {
  const { conversationId, groupId, personaId, personaName } = input;

  // 1. Load conversation history
  const messages = await getMessages(conversationId);
  if (messages.length === 0) {
    throw new Error('No messages found in conversation');
  }

  // 2. Prepare conversation transcript
  const transcript = messages
    .filter(m => m.role === 'user' || m.role === 'assistant')
    .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n\n');

  // If existing persona, include it as context for update
  let existingContext = '';
  if (personaId) {
    const existing = await getPersona(personaId);
    if (existing) {
      existingContext = `\nExisting persona profile:\n${existing.systemPrompt}\n\nUpdate this profile with new information from the conversation below.`;
    }
  }

  // 3. Distill: LLM extracts structured profile
  const distillMessages: LLMMessage[] = [
    { role: 'system', content: DISTILL_PROMPT },
    { role: 'user', content: `${existingContext}\n\nConversation:\n${transcript.slice(0, 8000)}` },
  ];

  let distillData = await completeJson(distillMessages, { temperature: 0.1, maxTokens: 2000 });
  const choice = distillData.choices?.[0]?.message;
  let rawJson = choice?.content || choice?.reasoning_content?.split('```json')?.pop()?.split('```')?.[0]?.trim();

  if (!rawJson) {
    const fallbackMessages: LLMMessage[] = [
      { role: 'system', content: DISTILL_PROMPT },
      { role: 'user', content: `Conversation:\n${transcript.slice(0, 2000)}` },
    ];
    const fallbackData = await completeJson(fallbackMessages, { model: 'deepseek-chat', temperature: 0, maxTokens: 1000 });
    rawJson = fallbackData.choices?.[0]?.message?.content ?? undefined;
    if (!rawJson) {
      throw new Error(`LLM returned empty content`);
    }
  }

  let extracted: DistillOutput['extracted'];
  try {
    extracted = JSON.parse(rawJson.replace(/```json\n?/g, '').replace(/```/g, '').trim());
  } catch {
    throw new Error(`Failed to parse distillation JSON: ${rawJson.slice(0, 200)}`);
  }

  // 4. Build system prompt from extracted profile
  const promptMessages: LLMMessage[] = [
    { role: 'user', content: BUILD_PROMPT
      .replace('{identity}', extracted.identity || 'Unknown')
      .replace('{expertise}', extracted.expertise?.join(', ') || 'General')
      .replace('{preferences}', extracted.preferences?.join(', ') || 'Standard')
      .replace('{goals}', extracted.goals?.join(', ') || 'General assistance')
      .replace('{style}', extracted.style || 'concise')
    },
  ];

  const promptData = await completeJson(promptMessages, { temperature: 0.3, maxTokens: 800, model: 'deepseek-chat' });
  const systemPrompt = promptData.choices?.[0]?.message?.content?.trim() || 'You are a helpful assistant.';

  // 5. Create or update persona
  let finalPersonaId: string;
  let finalName: string;

  if (personaId) {
    await updatePersona(personaId, {
      name: personaName || extracted.identity?.slice(0, 30) || 'Generated Persona',
      systemPrompt,
      traits: extracted,
    });
    finalPersonaId = personaId;
    const p = await getPersona(personaId);
    finalName = p?.name || 'Generated Persona';
  } else {
    const persona = await createPersona({
      name: personaName || extracted.identity?.slice(0, 30) || 'Generated Persona',
      systemPrompt,
      traits: extracted,
      groupId,
    });
    finalPersonaId = persona.id;
    finalName = persona.name;
  }

  return {
    personaId: finalPersonaId,
    personaName: finalName,
    extracted,
    systemPrompt,
    messageCount: messages.length,
  };
}

// ─── Register ───

export const personaDistillerSkill: Skill<DistillInput, DistillOutput> = {
  name: 'persona-distiller',
  description: 'Analyzes conversation history to extract user profile and generate/update a persona',
  run: distillPersona,
};

registerSkill(personaDistillerSkill);
