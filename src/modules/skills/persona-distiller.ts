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
import { env } from '../../config/env.js';
import { registerSkill, type Skill } from './registry.js';

// ─── Types ───

export interface DistillInput {
  /** Conversation to analyze */
  conversationId: string;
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
  const { conversationId, personaId, personaName } = input;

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
  const distillRes = await fetch(env.LLM_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${env.LLM_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.LLM_MODEL,
      messages: [
        { role: 'system', content: DISTILL_PROMPT },
        { role: 'user', content: `${existingContext}\n\nConversation:\n${transcript.slice(0, 8000)}` },
      ],
      temperature: 0.1,
      max_tokens: 2000, // v4-pro reasoning model needs extra tokens for thinking
      stream: false,
    }),
  });

  if (!distillRes.ok) {
    const errText = await distillRes.text().catch(() => '');
    throw new Error(`Distillation LLM error: ${distillRes.status} ${errText.slice(0, 200)}`);
  }

  const distillData = await distillRes.json() as any;
  const choice = distillData?.choices?.[0]?.message;
  const rawJson = choice?.content || choice?.reasoning_content?.split('```json')?.pop()?.split('```')?.[0]?.trim();
  if (!rawJson) {
    throw new Error(`LLM returned empty content. Full response: ${JSON.stringify(distillData).slice(0, 300)}`);
  }

  const extracted = JSON.parse(rawJson.replace(/```json\n?/g, '').replace(/```/g, '').trim()) as DistillOutput['extracted'];

  // 4. Build system prompt from extracted profile
  const promptRes = await fetch(env.LLM_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${env.LLM_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.LLM_MODEL,
      messages: [
        { role: 'user', content: BUILD_PROMPT
          .replace('{identity}', extracted.identity || 'Unknown')
          .replace('{expertise}', extracted.expertise?.join(', ') || 'General')
          .replace('{preferences}', extracted.preferences?.join(', ') || 'Standard')
          .replace('{goals}', extracted.goals?.join(', ') || 'General assistance')
          .replace('{style}', extracted.style || 'concise')
        },
      ],
      temperature: 0.3,
      max_tokens: 800,
      stream: false,
    }),
  });

  const promptData = await promptRes.json() as any;
  const systemPrompt = promptData.choices?.[0]?.message?.content?.trim() || 'You are a helpful assistant.';

  // 5. Create or update persona
  let finalPersonaId: string;
  let finalName: string;

  if (personaId) {
    await updatePersona(personaId, {
      name: personaName || extracted.identity?.slice(0, 30) || 'Generated Persona',
      systemPrompt,
    });
    finalPersonaId = personaId;
    const p = await getPersona(personaId);
    finalName = p?.name || 'Generated Persona';
  } else {
    const persona = await createPersona({
      name: personaName || extracted.identity?.slice(0, 30) || 'Generated Persona',
      systemPrompt,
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
