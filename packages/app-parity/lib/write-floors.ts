import * as ts from "typescript-5";
import type { Surface } from "./config.js";
import { propertyName, unwrap } from "./controllers.js";
import type { FloorsConfig } from "./levels.js";
import { ParityError } from "./parity-error.js";

function literalObject(node: ts.Expression | undefined, message: string) {
  const value = node && unwrap(node);
  const isLiteral = value !== undefined && ts.isObjectLiteralExpression(value);
  if (!isLiteral || value.properties.some((p) => propertyName(p) === null)) {
    throw new ParityError(message);
  }
  return value;
}

function configArgument(sf: ts.SourceFile): ts.Expression | undefined {
  const exported = sf.statements.find(ts.isExportAssignment)?.expression;
  const value = exported && unwrap(exported);
  if (!value || !ts.isCallExpression(value)) return value;
  const { expression, arguments: args } = value;
  const isDefine = ts.isIdentifier(expression) && expression.text === "defineParityConfig";
  return isDefine ? args[0] : undefined;
}

export function raiseFloors(
  source: string,
  file: string,
  scores: FloorsConfig,
): { source: string; raised: FloorsConfig } {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.ESNext, true);
  const needs = `${file}: --write-floors needs`;
  const config = literalObject(
    configArgument(sf),
    `${needs} the config as a literal object, with no spread`,
  );
  const property = config.properties.filter((p) => propertyName(p) === "floors").at(-1);
  const written =
    property &&
    literalObject(
      ts.isPropertyAssignment(property) ? property.initializer : undefined,
      `${needs} floors as a literal object, with no spread`,
    );
  const current = new Map<string, ts.NumericLiteral>();
  for (const own of written?.properties ?? []) {
    const surface = propertyName(own)!;
    const value = ts.isPropertyAssignment(own) ? unwrap(own.initializer) : own;
    if (!ts.isNumericLiteral(value)) {
      throw new ParityError(`${needs} floors.${surface} as a literal number`);
    }
    current.set(surface, value);
  }
  const raised: FloorsConfig = {};
  const added: string[] = [];
  const edits: { start: number; end: number; text: string }[] = [];
  for (const [surface, score] of Object.entries(scores) as [Surface, number][]) {
    const floor = Math.floor(score * 10) / 10;
    const value = current.get(surface);
    if (value && floor <= Number(value.text)) continue;
    raised[surface] = floor;
    if (value) edits.push({ start: value.getStart(sf), end: value.end, text: `${floor}` });
    else added.push(`${surface}: ${floor}`);
  }
  if (added.length > 0) {
    const { properties } = written ?? config;
    const text = written ? added.join(", ") : `floors: { ${added.join(", ")} }`;
    const last = properties.at(-1);
    if (last) {
      const comment = ts.getTrailingCommentRanges(source, properties.end)?.at(-1);
      const at = comment?.end ?? properties.end;
      const isLineComment = comment?.kind === ts.SyntaxKind.SingleLineCommentTrivia;
      const indent = /\r?\n[ \t]*$/.exec(source.slice(0, last.getStart(sf)))?.[0];
      const comma = properties.hasTrailingComma ? "," : "";
      const gap = indent ?? (isLineComment ? "\n" : " ");
      edits.push({ start: at, end: at, text: `${gap}${text}${comma}` });
      if (!comma) edits.push({ start: last.end, end: last.end, text: "," });
    } else {
      edits.push({ start: properties.pos, end: properties.pos, text: ` ${text} ` });
    }
  }
  const output = edits
    .sort((a, b) => b.start - a.start)
    .reduce((read, { start, end, text }) => read.slice(0, start) + text + read.slice(end), source);
  return { source: output, raised };
}
