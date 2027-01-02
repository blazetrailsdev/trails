export interface LineAndCharacter {
  line: number;
  character: number;
}

export type TseLines = ReadonlyMap<
  number,
  readonly { line: number; genCol: number; srcCol: number }[]
>;

export function tseLines(
  mappings: readonly { genLine: number; srcLine: number; genCol?: number; srcCol?: number }[],
): TseLines {
  const lines = new Map<number, { line: number; genCol: number; srcCol: number }[]>();
  for (const m of [...mappings].sort((a, b) => (a.genCol ?? 0) - (b.genCol ?? 0))) {
    if (!lines.has(m.genLine)) lines.set(m.genLine, []);
    lines.get(m.genLine)!.push({ line: m.srcLine, genCol: m.genCol ?? 0, srcCol: m.srcCol ?? 0 });
  }
  return lines;
}

export function tsePosition(
  lines: TseLines,
  position: LineAndCharacter,
): LineAndCharacter | undefined {
  const segments = lines.get(position.line);
  if (segments === undefined || segments.length === 0) return undefined;
  let i = 0;
  while (i + 1 < segments.length && segments[i + 1].genCol <= position.character) i++;
  const { line, genCol, srcCol } = segments[i];
  const next = segments[i + 1];
  const character = srcCol + Math.max(0, position.character - genCol);
  if (next?.line === line) {
    return { line, character: Math.max(srcCol, Math.min(character, next.srcCol)) };
  }
  return { line, character: i > 0 ? srcCol : character };
}
