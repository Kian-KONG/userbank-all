/**
 * Skills Registry — pluggable, configurable, composable.
 *
 * Each skill is a pure async function with typed input/output.
 * The registry centralizes discovery and invocation.
 */

export interface Skill<I = any, O = any> {
  /** Unique skill identifier */
  name: string;
  /** Human-readable description */
  description: string;
  /** Run the skill */
  run(input: I): Promise<O>;
}

const skills = new Map<string, Skill>();

export function registerSkill<I, O>(skill: Skill<I, O>): void {
  if (skills.has(skill.name)) {
    throw new Error(`Skill "${skill.name}" is already registered`);
  }
  skills.set(skill.name, skill);
}

export function getSkill<I = any, O = any>(name: string): Skill<I, O> | undefined {
  return skills.get(name) as Skill<I, O> | undefined;
}

export function listSkills(): { name: string; description: string }[] {
  return [...skills.values()].map(s => ({ name: s.name, description: s.description }));
}

export async function runSkill<I = any, O = any>(name: string, input: I): Promise<O> {
  const skill = getSkill<I, O>(name);
  if (!skill) throw new Error(`Skill "${name}" not found. Available: ${[...skills.keys()].join(', ')}`);
  return skill.run(input);
}
