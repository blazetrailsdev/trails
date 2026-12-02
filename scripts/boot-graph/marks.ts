export type Marks = Record<string, number>;

/**
 * Only-shrink: a measured value above its committed mark is a rise, and the
 * mark to write is never above the committed one.
 */
export function ratchet(committed: Marks, measured: Marks): { marks: Marks; rises: string[] } {
  const marks: Marks = {};
  const rises: string[] = [];
  for (const [key, now] of Object.entries(measured)) {
    const was = committed[key] ?? now;
    if (now > was) rises.push(`${key}: ${was} → ${now}`);
    marks[key] = Math.min(was, now);
  }
  return { marks, rises };
}
