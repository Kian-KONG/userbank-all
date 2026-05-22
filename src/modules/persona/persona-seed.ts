import { db, personas } from '../../plugins/db.js';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

interface SeedPersona {
  id: string;
  name: string;
  description: string;
  emoji: string;
  category: string;
  systemPrompt: string;
  traits: Record<string, unknown>;
}

export async function seedPersonas(): Promise<void> {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const filePath = join(__dirname, '..', '..', 'data', 'seed-personas.json');
  const raw = await readFile(filePath, 'utf-8');
  const data = JSON.parse(raw) as { personas: SeedPersona[] };

  for (const p of data.personas) {
    const now = new Date().toISOString();
    await db
      .insert(personas)
      .values({
        id: p.id,
        name: p.name,
        description: p.description,
        systemPrompt: p.systemPrompt,
        avatar: `emoji:${p.emoji}`,
        traits: p.traits as Record<string, unknown>,
        model: 'deepseek-v4-pro',
        temperature: 0.7,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
  }
}
