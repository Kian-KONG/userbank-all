import { db, personaGenerators } from '../../plugins/db.js';
import { eq } from 'drizzle-orm';

export interface PersonaGeneratorRow {
  id: string;
  name: string;
  prompt: string;
  category: string;
  createdAt: string;
  updatedAt: string;
}

export async function getGenerator(id: string): Promise<PersonaGeneratorRow | null> {
  const [row] = await db.select().from(personaGenerators).where(eq(personaGenerators.id, id)).limit(1);
  return (row ?? null) as PersonaGeneratorRow | null;
}

export async function listGenerators(): Promise<PersonaGeneratorRow[]> {
  return await db.select().from(personaGenerators) as PersonaGeneratorRow[];
}
