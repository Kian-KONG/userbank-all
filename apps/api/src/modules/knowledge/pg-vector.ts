/** Format a float array for PostgreSQL `vector` columns. */
export function toPgVector(values: number[]): string {
  return `[${values.map(v => Number(v)).join(',')}]`;
}
