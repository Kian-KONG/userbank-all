/** Keep the newest row per filename so superseded SSH/legacy imports stay hidden. */
export function preferLatestDocumentByFilename<
  T extends { id: string; filename: string; createdAt: string },
>(docs: T[]): T[] {
  const latest = new Map<string, T>();
  for (const doc of docs) {
    const prev = latest.get(doc.filename);
    if (!prev) {
      latest.set(doc.filename, doc);
      continue;
    }
    const prevTs = Date.parse(prev.createdAt) || 0;
    const nextTs = Date.parse(doc.createdAt) || 0;
    if (nextTs > prevTs || (nextTs === prevTs && doc.id > prev.id)) {
      latest.set(doc.filename, doc);
    }
  }
  const keep = new Set(Array.from(latest.values()).map((doc) => doc.id));
  return docs.filter((doc) => keep.has(doc.id));
}
