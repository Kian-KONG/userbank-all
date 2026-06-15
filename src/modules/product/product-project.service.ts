import { randomUUID } from 'node:crypto';
import { db, productProjects } from '../../plugins/db.js';
import { eq } from 'drizzle-orm';
import type { InferSelectModel, InferInsertModel } from 'drizzle-orm';

export type ProductProject = InferSelectModel<typeof productProjects>;
export type ProductProjectInput = Omit<InferInsertModel<typeof productProjects>, 'id' | 'createdAt' | 'updatedAt'>;

export async function listProjects(groupId: string): Promise<ProductProject[]> {
  return await db.select().from(productProjects)
    .where(eq(productProjects.groupId, groupId))
    .orderBy(productProjects.updatedAt) as ProductProject[];
}

export async function getProject(id: string): Promise<ProductProject | null> {
  const [row] = await db.select().from(productProjects).where(eq(productProjects.id, id)).limit(1);
  return (row ?? null) as ProductProject | null;
}

export async function createProject(input: Partial<ProductProjectInput> & Pick<ProductProjectInput, 'name'>): Promise<ProductProject> {
  const now = new Date().toISOString();
  const project: InferInsertModel<typeof productProjects> = {
    id: randomUUID(),
    name: input.name,
    description: input.description ?? '',
    ideaDescription: input.ideaDescription ?? '',
    problemStatement: input.problemStatement ?? '',
    valueProposition: input.valueProposition ?? '',
    competitiveLandscape: input.competitiveLandscape ?? '',
    salesModel: input.salesModel ?? '',
    technicalFactors: input.technicalFactors ?? '',
    targetAudience: input.targetAudience ?? '',
    csvData: input.csvData ?? null,
    csvFilename: input.csvFilename ?? null,
    personaId: input.personaId ?? null,
    personaIds: input.personaIds ?? null,
    groupId: input.groupId ?? null,
    source: input.source ?? 'user',
    status: input.status ?? 'draft',
    evaluation: input.evaluation ?? null,
    evaluations: input.evaluations ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(productProjects).values(project);
  return project as ProductProject;
}

export async function updateProject(id: string, input: Partial<ProductProjectInput>): Promise<ProductProject | null> {
  const existing = await getProject(id);
  if (!existing) return null;

  const updated = {
    ...existing,
    name: input.name ?? existing.name,
    description: input.description ?? existing.description,
    ideaDescription: input.ideaDescription ?? existing.ideaDescription,
    problemStatement: input.problemStatement ?? existing.problemStatement,
    valueProposition: input.valueProposition ?? existing.valueProposition,
    competitiveLandscape: input.competitiveLandscape ?? existing.competitiveLandscape,
    salesModel: input.salesModel ?? existing.salesModel,
    technicalFactors: input.technicalFactors ?? existing.technicalFactors,
    targetAudience: input.targetAudience ?? existing.targetAudience,
    csvData: input.csvData !== undefined ? input.csvData : existing.csvData,
    csvFilename: input.csvFilename !== undefined ? input.csvFilename : existing.csvFilename,
    personaId: input.personaId !== undefined ? input.personaId : existing.personaId,
    personaIds: input.personaIds !== undefined ? input.personaIds : existing.personaIds,
    status: input.status ?? existing.status,
    evaluation: input.evaluation !== undefined ? input.evaluation : existing.evaluation,
    evaluations: input.evaluations !== undefined ? input.evaluations : existing.evaluations,
    updatedAt: new Date().toISOString(),
  };

  await db.update(productProjects).set(updated as any).where(eq(productProjects.id, id));
  return updated as ProductProject;
}

export async function deleteProject(id: string): Promise<boolean> {
  const existing = await getProject(id);
  if (!existing) return false;
  if (existing.source === 'seed') return false;
  await db.delete(productProjects).where(eq(productProjects.id, id));
  return true;
}
