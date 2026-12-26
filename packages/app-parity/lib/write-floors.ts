import * as ts from "typescript-5";
import type { Surface } from "./config.js";
import { unwrap, propertyName } from "./controllers.js";
import { ParityError } from "./parity-error.js";

export type Floors = { [S in Surface]?: number };

function objectLiteral(node: ts.Expression | undefined, message: string) {
  const value = node && unwrap(node);
  if (value && ts.isObjectLiteralExpression(value)) return value;
  throw new ParityError(message);
}

export function raiseFloors(source: string, file: string, scores: Floors) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.ESNext, true);
  const exported = sf.statements.find(ts.isExportAssignment)?.expression;
  const call = exported && unwrap(exported);
  const needs = `${file}: --write-floors needs`;
  const config = objectLiteral(
    call && ts.isCallExpression(call) ? call.arguments[0] : call,
    `${needs} the config as a literal object`,
  );
  const floors = config.properties.find((p) => propertyName(p) === "floors");
  const value = floors && (ts.isPropertyAssignment(floors) ? floors.initializer : undefined);
  const written = floors && objectLiteral(value, `${needs} floors as a literal object`);
  const raised: Floors = {};
  const added: string[] = [];
  const edits: { start: number; end: number; text: string }[] = [];
  for (const [surface, score] of Object.entries(scores) as [Surface, number][]) {
    const floor = Math.floor(score * 10) / 10;
    const own = written?.properties.find((p) => propertyName(p) === surface);
    const current = own && (ts.isPropertyAssignment(own) ? unwrap(own.initializer) : own);
    if (current && !ts.isNumericLiteral(current)) {
      throw new ParityError(`${needs} floors.${surface} as a number`);
    }
    if (current && floor <= Number(current.text)) continue;
    raised[surface] = floor;
    if (current) edits.push({ start: current.getStart(sf), end: current.end, text: `${floor}` });
    else added.push(`${surface}: ${floor}`);
  }
  if (added.length > 0) {
    const host = written ?? config;
    const text = written ? added.join(", ") : `floors: { ${added.join(", ")} }`;
    const last = host.properties.at(-1);
    const at = last?.end ?? host.getStart(sf) + 1;
    const indent = /^\n\s*/.exec(last?.getFullText(sf) ?? "")?.[0] ?? " ";
    edits.push({ start: at, end: at, text: last ? `,${indent}${text}` : ` ${text} ` });
  }
  const output = edits
    .sort((a, b) => b.start - a.start)
    .reduce((read, { start, end, text }) => read.slice(0, start) + text + read.slice(end), source);
  return { source: output, raised };
}
