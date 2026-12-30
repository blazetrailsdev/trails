import { tokenize, TseSyntaxError } from "./lexer.js";

export type TseNode =
  | { kind: "text"; value: string; srcLine: number }
  | { kind: "code"; value: string; srcLine: number; srcCol?: number; continues?: boolean }
  | { kind: "expr"; value: string; srcLine: number; srcCol?: number }
  | { kind: "blockExpr"; value: string; srcLine: number; srcCol?: number; raw?: boolean }
  | { kind: "rawExpr"; value: string; srcLine: number; srcCol?: number };

export interface TseAst {
  nodes: TseNode[];
  localsSignature: string | null;
  localsLine: number;
  typesAnnotation: string | null;
  formatAnnotation: string | null;
}

const LOCALS_RE = /^\s*locals:\s*\((.*)\)\s*$/s;
const FORMAT_RE = /^\s*format:\s*"([^"]+)"\s*$/;

export function parse(
  source: string,
  trim = true,
  erb = false,
  trimMode: string | null = null,
): TseAst {
  const nodes: TseNode[] = [];
  let localsSignature: string | null = null;
  let localsLine = 0;
  let typesAnnotation: string | null = null;
  let formatAnnotation: string | null = null;

  for (const tok of tokenize(source, trim, erb, trimMode)) {
    if (tok.kind === "text") {
      if (tok.value.length > 0)
        nodes.push({ kind: "text", value: tok.value, srcLine: tok.srcLine });
    } else if (tok.kind === "comment") {
      const m = LOCALS_RE.exec(tok.value);
      if (m && localsSignature === null) {
        localsSignature = m[1].trim() || "**nil";
        localsLine = tok.srcLine;
      }
    } else if (tok.kind === "typesMagic") {
      const typesMatch = /^\s*types:\s*/.exec(tok.value);
      const formatMatch = FORMAT_RE.exec(tok.value);
      if (formatMatch) {
        if (formatAnnotation === null) formatAnnotation = formatMatch[1]!;
      } else if (typesMatch) {
        if (typesAnnotation === null)
          typesAnnotation = tok.value.slice(typesMatch[0].length).trim();
      } else {
        throw new TseSyntaxError(`unknown <%! ... !%> directive: ${tok.value.trim()}`, tok);
      }
    } else {
      nodes.push({
        kind: tok.kind,
        value: tok.value,
        srcLine: tok.srcLine,
        srcCol: tok.srcCol,
        ...(tok.raw === true && { raw: true }),
      });
    }
  }
  return { nodes, localsSignature, localsLine, typesAnnotation, formatAnnotation };
}
