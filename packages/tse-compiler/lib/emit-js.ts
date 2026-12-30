import { TseSyntaxError } from "./lexer.js";
import { parse, type TseAst, type TseNode } from "./parser.js";
import { generateSourceMap, type RawSourceMap, type LineMapping } from "./source-map.js";

export interface EmitJsOptions {
  escapeIgnore?: boolean;
  trim?: boolean;
  erb?: boolean;
  trimMode?: string | null;
  preamble?: string;
  postamble?: string;
  async?: boolean;
  fileName?: string;
  sourceFileName?: string;
  bufvar?: string;
  putCmd?: string;
  insertCmd?: string;
}

export interface EmitResult {
  code: string;
  sourceMap: RawSourceMap | null;
  localsSignature: string | null;
  typesAnnotation: string | null;
}

export function compileJs(source: string, options: EmitJsOptions = {}): EmitResult {
  const ast = parse(source, options.trim !== false, options.erb === true, options.trimMode ?? null);
  const { code, mappings } = emit(ast, options);
  const sourceMap =
    options.fileName && options.sourceFileName
      ? generateSourceMap(options.fileName, options.sourceFileName, source, mappings)
      : null;
  return {
    code,
    sourceMap,
    localsSignature: ast.localsSignature,
    typesAnnotation: ast.typesAnnotation,
  };
}

export const BLOCK_CLOSE_RE = /^\s*\}\)*\s*;?\s*$/;

export const ARROW_BLOCK_RE = /=>\s*\{\s*$/;

function arrowStart(value: string): number {
  const arrow = /\s*=>\s*\{\s*$/.exec(value)!;
  let start = arrow.index;
  if (value[start - 1] === ")") {
    let depth = 0;
    for (start -= 1; start >= 0; start--) {
      if (value[start] === ")") depth++;
      else if (value[start] === "(" && --depth === 0) break;
    }
  } else {
    while (start > 0 && /[\w$]/.test(value[start - 1])) start--;
  }
  const asyncPrefix = /(?<![\w$])async\s+$/.exec(value.slice(0, start));
  return asyncPrefix === null ? start : asyncPrefix.index;
}

function asyncArrow(value: string): string {
  const start = arrowStart(value);
  if (/^async\s/.test(value.slice(start))) return value;
  return `${value.slice(0, start)}async ${value.slice(start)}`;
}

function markedBlock(value: string): string {
  const start = arrowStart(value);
  return `${value.slice(0, start)}${BLOCK_MARK}(${value.slice(start)}`;
}

/** @noRailsEquivalent PERMANENT */
export const BLOCK_MARK = "_tseBlock";

/** @noRailsEquivalent PERMANENT */
export function unmarkBlocks(snippet: string, column: number): [string, number] {
  const mark = `${BLOCK_MARK}(`;
  let unmarked = "";
  let shifted = column;
  let from = 0;
  for (let at = snippet.indexOf(mark); at !== -1; at = snippet.indexOf(mark, from)) {
    unmarked += snippet.slice(from, at);
    if (at < column) shifted -= Math.min(mark.length, column - at);
    from = at + mark.length;
  }
  return [unmarked + snippet.slice(from), shifted];
}

const STATEMENT_KEYWORD_RE =
  /^(?:if|else|return|for|while|do|switch|case|const|let|var|await|throw|yield|new|typeof|void|delete|function|class)\b/;

const FOR_EACH_ARROW_RE = /^\s*(?:async\s+)?(?:\([\s\S]*\)|[\w$]+)\s*=>\s*\{$/;

function isLoneForEachStatement(value: string): boolean {
  const code = value.trim();
  if (!ARROW_BLOCK_RE.test(code)) return false;
  const mask = codeMask(code);
  const start = mask.findIndex((m, i) => m && !/\s/.test(code[i]));
  if (start === -1 || code[start] === "}" || STATEMENT_KEYWORD_RE.test(code.slice(start))) {
    return false;
  }
  let depth = 0;
  let forEachAt = -1;
  let forEachLength = 0;
  for (let i = 0; i < code.length; i++) {
    if (!mask[i]) continue;
    const ch = code[i];
    if (depth === 0 && forEachAt === -1) {
      if (ch === ";" || ch === ",") return false;
      if ((ch === "&" || ch === "|") && code[i + 1] === ch) return false;
      if (ch === "?" && code[i + 1] !== ".") return false;
      if (ch === "\n" && i > start) {
        const next = mask.findIndex((m, j) => j > i && m && !/\s/.test(code[j]));
        let prev = i - 1;
        while (prev >= 0 && (!mask[prev] || /\s/.test(code[prev]))) prev--;
        const continues = code[prev] === "." || code[next] === "." || code.startsWith("?.", next);
        if (next !== -1 && !continues) return false;
      }
      if (ch === "=" && !/[=!<>]/.test(code[i - 1] ?? "") && !/[=>]/.test(code[i + 1] ?? "")) {
        return false;
      }
      if (ch === "=" && code[i + 1] === ">") return false;
      const forEach = ch === "." ? /^\.\s*forEach\(/.exec(code.slice(i)) : null;
      if (forEach !== null) {
        forEachAt = i;
        forEachLength = forEach[0].length;
      }
    }
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth--;
    if (depth < 0) return false;
  }
  return (
    forEachAt > 0 && depth === 2 && FOR_EACH_ARROW_RE.test(code.slice(forEachAt + forEachLength))
  );
}

export const FUNCTION_BLOCK_RE = /(?:=>|\bfunction\b[^{]*)\s*\{\s*$/;

const REGEX_PRECEDING_KEYWORD_RE =
  /(?:^|[^\w$])(?:return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await)$/;

function codeMask(code: string, comments: boolean[] = []): boolean[] {
  const mask = new Array<boolean>(code.length).fill(false);
  const templateDepths: number[] = [];
  let inTemplate = false;
  let depth = 0;
  let prev = "";
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];
    if (inTemplate) {
      if (ch === "\\") {
        i += 2;
      } else if (ch === "`") {
        inTemplate = false;
        prev = "`";
        i++;
      } else if (ch === "$" && next === "{") {
        templateDepths.push(depth);
        inTemplate = false;
        prev = "{";
        i += 2;
      } else {
        i++;
      }
    } else if (ch === "`") {
      inTemplate = true;
      i++;
    } else if (ch === "}" && templateDepths[templateDepths.length - 1] === depth) {
      templateDepths.pop();
      inTemplate = true;
      i++;
    } else if (ch === '"' || ch === "'") {
      i++;
      while (i < code.length && code[i] !== ch) i += code[i] === "\\" ? 2 : 1;
      i++;
      prev = ch;
    } else if (ch === "/" && next === "/") {
      while (i < code.length && code[i] !== "\n") comments[i++] = true;
    } else if (ch === "/" && next === "*") {
      const end = code.indexOf("*/", i + 2);
      const after = end === -1 ? code.length : end + 2;
      while (i < after) comments[i++] = true;
    } else if (ch === "/" && isRegexStart(code, i, prev)) {
      let inClass = false;
      i++;
      while (i < code.length && (code[i] !== "/" || inClass)) {
        if (code[i] === "\\") i++;
        else if (code[i] === "[") inClass = true;
        else if (code[i] === "]") inClass = false;
        i++;
      }
      i++;
      while (i < code.length && /[a-z]/.test(code[i])) i++;
      prev = "/";
    } else {
      mask[i] = true;
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
      if (!/\s/.test(ch)) prev = ch;
      i++;
    }
  }
  return mask;
}

function isRegexStart(code: string, i: number, prev: string): boolean {
  if (prev === "") return true;
  if (prev === "+" || prev === "-") {
    const before = code.slice(0, i).trimEnd();
    return before[before.length - 2] !== prev;
  }
  if (/[(,=:[!&|?{;*%<>~^]/.test(prev)) return true;
  return REGEX_PRECEDING_KEYWORD_RE.test(code.slice(0, i).trimEnd());
}

export function netBraceDepth(code: string): number {
  const mask = codeMask(code);
  let depth = 0;
  for (let i = 0; i < code.length; i++) {
    if (!mask[i]) continue;
    if (code[i] === "{") depth++;
    else if (code[i] === "}") depth--;
  }
  return depth;
}

const FLOW_READ_RE =
  /(?<![\w$.])(?:(_layoutFor|contentFor|isContentFor|_|yield)\s*\(|yield(?![\w$]))/y;

export function awaitFlowReads(
  code: string,
  mask: boolean[] = codeMask(code),
  start = 0,
  end = code.length,
): string {
  let out = "";
  let depth = 0;
  let functionDepth: number | null = null;
  let i = start;
  while (i < end) {
    const ch = code[i];
    if (!mask[i]) {
      out += ch;
      i++;
      continue;
    }
    if (functionDepth === null) {
      if (code.startsWith("=>", i) || /^function(?![\w$])/.test(code.slice(i))) {
        if (!/[\w$]/.test(code[i - 1] ?? "")) functionDepth = depth;
      }
    }
    FLOW_READ_RE.lastIndex = i;
    const m = functionDepth === null ? FLOW_READ_RE.exec(code) : null;
    if (m !== null && m[1] === undefined) {
      out += "(await yield)";
      i += m[0].length;
      continue;
    }
    if (m !== null) {
      let close = i + m[0].length;
      for (let d = 1; close < end; close++) {
        if (!mask[close]) continue;
        if (code[close] === "(") d++;
        else if (code[close] === ")" && --d === 0) break;
      }
      if (close < end) {
        const args = awaitFlowReads(code, mask, i + m[0].length, close);
        out += `(await ${m[1] === "yield" ? "_(" : m[0]}${args}))`;
        i = close + 1;
        continue;
      }
    }
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth--;
    if (
      functionDepth !== null &&
      (depth < functionDepth || (depth === functionDepth && (ch === "," || ch === ";")))
    ) {
      functionDepth = null;
    }
    out += ch;
    i++;
  }
  return out;
}

export function netUnclosedParens(code: string): number {
  let depth = 0;
  for (const ch of code) {
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
  }
  return Math.max(0, depth);
}

/** @noRailsEquivalent PERMANENT */
export type Awaits = boolean | "thenable";

/** @noRailsEquivalent PERMANENT */
export const AWAITED_VALUE = "_tseV";

const IS_THENABLE = `typeof ${AWAITED_VALUE}?.then === "function"`;

const SETTLE_CALL = `_tseO--, _tseW = typeof _tseT?.then === "function" || _tseC.size === 0 ? null : globalThis.Promise.all(_tseC), _tseC.clear()`;

/** @noRailsEquivalent PERMANENT */
export const INSERTIONS: readonly string[] = [
  `let ${AWAITED_VALUE} = Object();`,
  `${AWAITED_VALUE} = `,
  `, ${IS_THENABLE} && await ${AWAITED_VALUE}`,
  "{ const _tseB = new globalThis.Set(); let _tseN = 0; let _tseF = 0; let _tseR = Object(); try { _tseR = ",
  ` const _tseP = (async () => { let ${AWAITED_VALUE} = Object(); _tseN++; try {`,
  `${BLOCK_MARK}(`,
  "await ",
  "async ",
  " const _tseC = new globalThis.Set(); let _tseO = 0, _tseT = Object(), _tseW = Object();",
  "({ v: await ({ o: (_tseO++, void globalThis.Promise.allSettled(_tseC), _tseC.clear()), v: _tseT = ",
  `, w: (${SETTLE_CALL}) }).v, w: await _tseW }).v`,
  "(_tseO++, void globalThis.Promise.allSettled(_tseC), _tseC.clear(), _tseT = ",
  `, ${SETTLE_CALL}, typeof _tseT?.then === "function" ? _tseT = await _tseT : _tseW !== null && await _tseW, _tseT)`,
  `let _tseA = Object()._, _tseD = 0; const _tseP = (async () => { let ${AWAITED_VALUE} = Object();`,
  "} catch (_tseE) { _tseD = 2; _tseA = _tseE; throw _tseE; } finally { _tseD ||= 1; } })(); if (_tseD === 2) { void _tseP.catch(() => {}); throw _tseA; } if (_tseD === 1) return _tseA; if (_tseO > 0) { _tseC.add(_tseP); void globalThis.Promise.resolve().then(() => { if (_tseC.has(_tseP)) _tseP.catch(() => {}); }); } return _tseP; ",
  "_tseA = ",
];

const [DECLARE_VALUE, ASSIGN_VALUE, AWAIT_VALUE, OPEN_CALL, OPEN_BODY] = INSERTIONS;
const [
  DECLARE_CALLS,
  OPEN_AWAITED_CALL,
  CLOSE_AWAITED_CALL,
  OPEN_THENABLE_CALL,
  CLOSE_THENABLE_CALL,
  OPEN_BLOCK,
  CLOSE_BLOCK,
  ASSIGN_ANSWER,
] = INSERTIONS.slice(8);
const CLOSE_BODY =
  "} catch (_tseE) { _tseF++; throw _tseE; } finally { _tseN--; } })(); _tseB.add(_tseP); return _tseP; ";
const AWAIT_CALL = `; if (typeof _tseR?.then === "function") _tseR = await _tseR; else if (_tseN + _tseF > 0) await globalThis.Promise.all(_tseB); } catch (_tseE) { void globalThis.Promise.allSettled(_tseB); throw _tseE; }`;

/** @noRailsEquivalent PERMANENT */
export function awaitedValue(expr: string, awaits: Awaits): string {
  if (awaits === false) return expr;
  const [open, close] = awaitedParens(awaits);
  return `${open}${awaitFlowReads(expr)}${close}`;
}

function awaitedParens(awaits: Awaits): [open: string, close: string] {
  if (awaits === false) return ["", ""];
  if (awaits === true) return ["await (", ")"];
  return [`(${ASSIGN_VALUE}(`, `), ${IS_THENABLE} ? await ${AWAITED_VALUE} : ${AWAITED_VALUE})`];
}

export interface EmitStep {
  node: TseNode;
  source?: TseNode;
  bufRef: string;
  awaits: Awaits;
  prefix?: string;
  suffix?: string;
  result?: string;
  raw?: boolean;
}

const STATEMENT_CALL_RE =
  /^(\s*)(await\s+)?(?!(?:if|for|while|switch|catch|function|return|else|do|try|yield|new|typeof|void|delete|throw)\b)((?:[\w$]+\.)*([\w$]+))\s*\(/;
const ASYNC_BLOCK_HELPER_RE =
  /^(?:(?:context|this)\.)?(?:contentFor|provide|cache|cacheIf|cacheUnless|capture)$/;

function closingParen(value: string, mask: boolean[], openParen: number): number {
  let depth = 0;
  for (let i = openParen; i < value.length; i++) {
    if (!mask[i]) continue;
    if (value[i] === "(") depth++;
    else if (value[i] === ")" && --depth === 0) return i;
  }
  return -1;
}

function asyncBlock(value: string): string {
  if (ARROW_BLOCK_RE.test(value.trimEnd())) return asyncArrow(value);
  if (/(?<![\w$])async\s+function(?![\w$])(?![\s\S]*(?<![\w$])function(?![\w$]))/.test(value)) {
    return value;
  }
  return value.replace(
    /(?<![\w$])function(?![\w$])(?![\s\S]*(?<![\w$])function(?![\w$]))/,
    "async function",
  );
}

function awaitedCall(
  value: string,
  mask: boolean[],
  start: number,
  end: number,
  awaits: Awaits,
): string {
  const segment = value.slice(start, end);
  const m = STATEMENT_CALL_RE.exec(segment);
  if (m === null || m[2] !== undefined) return segment;
  const close = closingParen(value, mask, start + m[0].length - 1);
  if (close === -1 || close >= end) return segment;
  const tail = [...value.slice(close + 1, end)].filter((_, i) => mask[close + 1 + i]).join("");
  if (!/^\s*$/.test(tail)) return segment;
  const call = value.slice(start + m[1].length, close + 1);
  return awaits === "thenable"
    ? `${m[1]}${ASSIGN_VALUE}${call}${AWAIT_VALUE}${value.slice(close + 1, end)}`
    : `${m[1]}await ${segment.slice(m[1].length)}`;
}

const CONTINUES_AFTER_RE = /(?:^|[^+])\+$|(?:^|[^-])-$|[*/%&|^=<>!~?:,.([{]$/;
const CONTINUES_BEFORE_RE = /^(?:[*/%&|^=<>?:,.()[\]{}`]|\+(?!\+)|-(?!-)|!=|in\b|instanceof\b)/;

function statementEnds(value: string, mask: boolean[], comments: boolean[]): number[] {
  const ends: number[] = [];
  const text = value
    .split("")
    .map((ch, i) => (comments[i] ? " " : ch))
    .join("");
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    if (!mask[i]) continue;
    const ch = value[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth--;
    if (depth !== 0) continue;
    if (ch === ";") ends.push(i);
    if (ch !== "\n") continue;
    const before = text.slice(0, i).trimEnd();
    const after = text.slice(i).trimStart();
    if (after === "" || before.endsWith(";")) continue;
    if (CONTINUES_AFTER_RE.test(before) || CONTINUES_BEFORE_RE.test(after)) continue;
    ends.push(i);
  }
  return ends;
}

function awaitedStatements(value: string, awaits: Awaits): [leading: string, last: string] {
  if (awaits === false) return ["", value];
  const comments: boolean[] = [];
  const mask = codeMask(value, comments);
  let leading = "";
  let start = 0;
  for (const end of statementEnds(value, mask, comments)) {
    leading += awaitedCall(value, mask, start, end, awaits) + value[end];
    start = end + 1;
  }
  return FUNCTION_BLOCK_RE.test(value.trimEnd())
    ? [leading, value.slice(start)]
    : [leading + awaitedCall(value, mask, start, value.length, awaits), ""];
}

function awaitedBlockHelper(value: string): string | null {
  const m = STATEMENT_CALL_RE.exec(value);
  if (m === null || !ASYNC_BLOCK_HELPER_RE.test(m[3])) return null;
  if (closingParen(value, codeMask(value), m[0].length - 1) !== -1) return null;
  return asyncBlock(m[2] === undefined ? `${m[1]}await ${value.slice(m[1].length)}` : value);
}

function forEachOpen(value: string, index: number, awaits: Awaits, declare: string): string {
  const queue = `_tseQ${index}`;
  const seed = `${queue} = (async () => {})()`;
  if (awaits !== "thenable") {
    return `{ let ${seed}; await ${value.trimStart()} ${queue} = (async () => { await ${queue};${declare}`;
  }
  const pending = `_tseN${index}`;
  return `{ let ${seed}, ${pending} = 0; ${ASSIGN_VALUE}${value.trimStart()} ${queue} = (async (_tseP = ${queue}) => { ${DECLARE_VALUE}${declare} if (${pending}++ > 0) await _tseP; try {`;
}

function forEachClose(value: string, index: number, awaits: Awaits): string {
  const queue = `_tseQ${index}`;
  const pending = `_tseN${index}`;
  const call = withoutComments(value).trim().replace(/\s*;$/, "").slice(1);
  return awaits === "thenable"
    ? `} catch (_tseE) { ${pending}++; throw _tseE; } finally { ${pending}--; } })().then(() => {}); }${call}${AWAIT_VALUE}; if (${pending} > 0) await ${queue}; }`
    : `})().then(() => {}); }${call}; await ${queue}; }`;
}

function withoutComments(value: string): string {
  const comments: boolean[] = [];
  codeMask(value, comments);
  return value
    .split("")
    .map((ch, i) => (comments[i] && ch !== "\n" ? " " : ch))
    .join("");
}

const STATEMENT_AFTER_BRACE_RE =
  /^\s*(?!(?:else|catch|finally|while|in|instanceof|as|satisfies)(?![\w$]))[\w${]/;

function statementAfterClose(after: string, brace: boolean): number {
  const semicolon = /^\s*;/.exec(after);
  if (semicolon !== null) return semicolon[0].length;
  const isStatement = STATEMENT_AFTER_BRACE_RE.test(after);
  return isStatement && (brace || /^[^\S\n]*\n/.test(after)) ? 0 : -1;
}

const BLOCK_OPEN_RE =
  /(?:^|[;{}]|\)|=>|(?<![\w$.])(?:else|do|try|finally|(?:default|case\b[^;{}]*?)\s*:))\s*$/;

function closedBrackets(value: string, mask: boolean[]): Map<number, number> {
  const closed = new Map<number, number>();
  const open: number[] = [];
  for (let i = 0; i < value.length; i++) {
    if (!mask[i]) continue;
    if (/[([{]/.test(value[i])) open.push(i);
    else if (/[)\]}]/.test(value[i]) && open.length > 0) closed.set(open.pop()!, i);
  }
  return closed;
}

function splitBlocks(node: TseNode): TseNode[] {
  if (node.kind === "text") return [node];
  if (node.kind !== "code") return splitBlockExpr(node);
  const { value } = node;
  const mask = codeMask(value);
  const text = withoutComments(value);
  const closed = closedBrackets(value, mask);
  const cuts = [0];
  const cut = (at: number): void => {
    if (text.slice(cuts[cuts.length - 1], at).trim() !== "" && text.slice(at).trim() !== "") {
      cuts.push(at);
    }
  };
  for (let i = 0; i < value.length; i++) {
    if (!mask[i]) continue;
    const ch = value[i];
    const close = closed.get(i);
    if (/[([{]/.test(ch)) {
      const isBlock = ch === "{" && BLOCK_OPEN_RE.test(text.slice(0, i));
      if (close !== undefined) {
        i = close;
        if (isBlock && STATEMENT_AFTER_BRACE_RE.test(text.slice(close + 1))) cut(close + 1);
      } else if (isBlock) cut(i + 1);
    } else if (/[)\]}]/.test(ch)) {
      if (ch === "}") cut(i);
      const length = statementAfterClose(text.slice(i + 1), ch === "}");
      if (length !== -1) cut(i + 1 + length);
    }
  }
  return cuts.map((start, i) => ({
    ...slicedNode(node, start, cuts[i + 1]),
    continues: value[cuts[i + 1]] === "}",
  }));
}

function slicedNode<T extends TseNode>(node: T, start: number, end?: number): T {
  const lines = node.value.slice(0, start).split("\n");
  const srcCol = "srcCol" in node ? (node.srcCol ?? 0) : 0;
  return {
    ...node,
    value: node.value.slice(start, end),
    srcLine: node.srcLine + lines.length - 1,
    srcCol: lines[lines.length - 1].length + (lines.length === 1 ? srcCol : 0),
  };
}

function splitBlockExpr(node: Exclude<TseNode, { kind: "text" }>): TseNode[] {
  const { value } = node;
  const open = openBraces(value).find((at) => FUNCTION_BLOCK_RE.test(value.slice(0, at + 1)));
  if (open === undefined) return [node];
  const after = value.slice(open + 1);
  if (node.kind === "blockExpr" && after.trim() === "") return [node];
  const raw = node.kind === "rawExpr" || (node.kind === "blockExpr" && node.raw);
  const opener: TseNode = { ...slicedNode(node, 0, open + 1), kind: "blockExpr", raw };
  if (withoutComments(after).trim() === "") return [opener];
  return [opener, ...splitBlocks({ ...slicedNode(node, open + 1), kind: "code" })];
}

function takesBlock(value: string): boolean {
  if (!ARROW_BLOCK_RE.test(value)) return false;
  const start = arrowStart(value);
  const mask = codeMask(value);
  let depth = 0;
  for (let i = start - 1; i >= 0; i--) {
    if (!mask[i]) continue;
    if (value[i] === ")" || value[i] === "]" || value[i] === "}") depth++;
    else if (value[i] === "(" || value[i] === "[" || value[i] === "{") {
      if (depth-- > 0) continue;
      const callee = /(?:([\w$]+)|[)\]])\s*$/.exec(value.slice(0, i));
      return value[i] === "(" && callee !== null && callee[1] !== "forEach";
    }
  }
  return false;
}

function openBraces(value: string): number[] {
  const mask = codeMask(value);
  const open: number[] = [];
  for (let i = 0; i < value.length; i++) {
    if (!mask[i]) continue;
    if (value[i] === "{") open.push(i);
    else if (value[i] === "}") open.pop();
  }
  return open;
}

function openFunctionDepths(value: string): number[] {
  const open = openBraces(value);
  return open.flatMap((index, i) =>
    FUNCTION_BLOCK_RE.test(value.slice(0, index + 1)) ? [open.length - 1 - i] : [],
  );
}

function withoutAwait(value: string): string {
  const call = value.replace(/^(\s*)await\s+/, "$1");
  if (call === value) return value;
  const mask = codeMask(call);
  let depth = 0;
  for (let i = 0; i < call.length; i++) {
    if (!mask[i]) continue;
    if (depth === 0 && !/[\w$.?\s([]/.test(call[i])) return value;
    if (call[i] === "(" || call[i] === "[" || call[i] === "{") depth++;
    else if (call[i] === ")" || call[i] === "]" || call[i] === "}") depth--;
  }
  return call;
}

const NOT_CALLEE_RE =
  /^(?:if|for|while|switch|catch|with|function|return|typeof|void|delete|throw|new|await|async|yield|case|do|else|in|of|instanceof|import|super)$/;

const ANSWER_READER_RE =
  /\.\s*(?:map|flatMap|filter|some|every|find|findIndex|findLast|findLastIndex|reduce|reduceRight|sort|toSorted|from|replace|replaceAll)\s*$/;

function calleeStart(text: string, opened: Map<number, number>, paren: number): number | null {
  let at = paren;
  for (;;) {
    const end = text.slice(0, at).trimEnd().length;
    const group = opened.get(end - 1);
    if (group !== undefined && text[end - 1] !== "}") {
      at = group;
      const before = /([\w$]*|[)\]])(?:\?\.)?\s*$/.exec(text.slice(0, at))![1];
      if (before !== "" && !NOT_CALLEE_RE.test(before)) continue;
    } else {
      const word = /[\w$]+$/.exec(text.slice(0, end));
      if (word === null) return null;
      at = word.index;
      if (NOT_CALLEE_RE.test(word[0]) && !/\.\s*$/.test(text.slice(0, at))) return null;
    }
    const dot = /[?!]?\.\s*$/.exec(text.slice(0, at));
    if (dot === null) break;
    at = dot.index;
  }
  return /(?<![\w$.])new\s*$/.test(text.slice(0, at)) ? null : at;
}

interface BlockCalls {
  starts: Map<number, number>;
  readers: Set<number>;
  awaited: boolean;
  concise: boolean;
}

function blockCalls(value: string): BlockCalls {
  const mask = codeMask(value);
  const text = withoutComments(value)
    .split("")
    .map((ch, i) => (mask[i] || ch === "\n" ? ch : " "));
  const closed = closedBrackets(value, mask);
  const opened = new Map([...closed].map(([open, close]) => [close, open]));
  const calls: BlockCalls = {
    starts: new Map(),
    readers: new Set(),
    awaited: false,
    concise: false,
  };
  const code = text.join("");
  let level = "";
  const isConcise = (): boolean => /=>/.test(level.slice(level.search(/[^,;]*$/)));
  for (let i = 0; i < value.length - 1; i++) {
    const close = closed.get(i);
    if (close !== undefined) {
      level += "()";
      i = close;
    } else if (mask[i] && /[([{]/.test(value[i])) {
      if (isConcise()) calls.concise = true;
      const start = value[i] === "(" ? calleeStart(code, opened, i) : null;
      if (start !== null && ANSWER_READER_RE.test(code.slice(0, i))) calls.readers.add(i);
      else if (start !== null && !calls.concise) {
        calls.starts.set(i, start);
        calls.awaited ||= /(?<![\w$.])await\s*$/.test(code.slice(0, start));
      }
      level = "";
    } else level += code[i];
  }
  level = level.replace(/=>\s*$/, "");
  if (isConcise() || /(?<![\w$])function\s*\*/.test(level)) calls.concise = true;
  return calls;
}

const METHOD_BODY_RE = /(?<![\w$.])(?!(?:if|for|while|switch|catch|with)\b)[\w$]+\s*\([^()]*\)\s*$/;

const TYPE_ARGUMENTS_RE = /<[\w$\s,.[\]|&]*>(?=\s*\()/g;

function lastOperand(value: string, mask: boolean[], text: string, start: number): number {
  const code = text.replace(TYPE_ARGUMENTS_RE, (types) => " ".repeat(types.length));
  const end = statementEnds(value.slice(start), mask.slice(start), [])[0] ?? value.length;
  let at = start;
  let depth = 0;
  for (let i = start; i < start + end && i < value.length; i++) {
    if (!mask[i]) continue;
    if (/[([{]/.test(code[i])) depth++;
    else if (/[)\]}]/.test(code[i]) && --depth < 0) break;
    else if (code[i] === "," && depth === 0) at = i + 1;
  }
  return at;
}

function assignedAnswers(value: string): string {
  const mask = codeMask(value);
  const text = withoutComments(value);
  const closed = closedBrackets(value, mask);
  const answers = new Set<number>();
  for (let i = 0; i < value.length; i++) {
    if (!mask[i]) continue;
    const close = closed.get(i);
    if (close !== undefined && value[i] === "{") {
      const isFunction =
        FUNCTION_BLOCK_RE.test(text.slice(0, i + 1)) || METHOD_BODY_RE.test(text.slice(0, i));
      if (isFunction) i = close;
    } else if (!/[\w$.]/.test(value[i - 1] ?? "")) {
      const answer = /^return(?![\w$])[^\S\n]*(?=[^\s;}:])/.exec(text.slice(i));
      if (answer !== null) answers.add(lastOperand(value, mask, text, i + "return".length));
    }
  }
  return value
    .split("")
    .map((ch, i) => (answers.has(i) ? ` ${ASSIGN_ANSWER}${ch}` : ch))
    .join("");
}

interface Bracket {
  before: string;
  after: string;
  takesBlock: boolean;
  block: "awaited" | "sync" | null;
}

export function* emitSteps(
  nodes: TseNode[],
  bufvar: string,
  async: boolean | undefined,
): Generator<EmitStep> {
  const split = nodes.flatMap(splitBlocks);
  const steps = [...stepsOf(split, bufvar, async, "")];
  const usesCalls = steps.some(({ node }) =>
    [OPEN_AWAITED_CALL, OPEN_THENABLE_CALL].some((open) => node.value.includes(open)),
  );
  if (!usesCalls) return yield* steps;
  const node: TseNode = { kind: "code", value: DECLARE_CALLS.trimStart(), srcLine: 0 };
  yield { node, bufRef: "_ob", awaits: false };
  yield* stepsOf(split, bufvar, async, DECLARE_CALLS);
}

function* stepsOf(
  nodes: TseNode[],
  bufvar: string,
  async: boolean | undefined,
  declare: string,
): Generator<EmitStep> {
  const innerDepths: number[] = [];
  const innerNodes: Extract<TseNode, { kind: "blockExpr" }>[] = [];
  const innerCallParens: number[] = [];
  const innerAwaits: Awaits[] = [];
  const innerBrackets: (number | null)[] = [];
  let braceDepth = 0;
  const functionDepths: number[] = [];
  const bodies: { depth: number; scope: string }[] = [];
  const forEachs: { depth: number; awaits: Awaits }[] = [];
  const markedDepths: number[] = [];
  const brackets: Bracket[] = [];
  const scope = (): string => [innerDepths, forEachs, functionDepths].map((s) => s.length).join();
  const awaitsHere = (): Awaits =>
    async === true &&
    functionDepths.length === 0 &&
    innerAwaits.every((a) => a) &&
    (innerDepths.length > 0 || bodies.length > 0 ? "thenable" : true);
  const closeFunctions = (): void => {
    while (functionDepths.length > 0 && braceDepth < functionDepths.at(-1)!) functionDepths.pop();
    while (bodies.length > 0 && braceDepth < bodies.at(-1)!.depth) bodies.pop();
  };
  const bracketed = (value: string, awaits: Awaits = false, calls?: BlockCalls): string => {
    const mask = codeMask(value);
    const starts = new Set(calls?.starts.values());
    const [open, close] =
      awaits === "thenable"
        ? [OPEN_THENABLE_CALL, CLOSE_THENABLE_CALL]
        : [OPEN_AWAITED_CALL, CLOSE_AWAITED_CALL];
    let out = "";
    for (let i = 0; i < value.length; i++) {
      if (starts.has(i)) out += open;
      if (mask[i] && /[)\]}]/.test(value[i])) {
        const bracket = brackets.pop();
        out += `${bracket?.before ?? ""}${value[i]}${bracket?.after ?? ""}`;
        continue;
      }
      out += value[i];
      if (!mask[i] || !/[([{]/.test(value[i])) continue;
      const isCall = calls?.starts.has(i) === true;
      const callee = /(?:([\w$]+)|[)\]])\s*$/.exec(value.slice(0, i));
      brackets.push({
        before: "",
        after: isCall ? close : "",
        takesBlock: value[i] === "(" && callee !== null && callee[1] !== "forEach",
        block: isCall ? "awaited" : calls?.readers.has(i) ? "sync" : null,
      });
    }
    return out;
  };
  const awaitedBlock = (
    value: string,
    awaits: Awaits,
    calls: BlockCalls,
  ): [value: string, awaited: boolean] => {
    const opened = bracketed(value, awaits, calls);
    const body = brackets.at(-1)!;
    const call = brackets
      .slice(0, -1)
      .reverse()
      .find((bracket) => bracket.block !== null);
    const awaited = !calls.concise && call?.block === "awaited";
    const marks = ARROW_BLOCK_RE.test(value) && brackets.at(-2)?.takesBlock === true;
    Object.assign(body, {
      before: awaited ? CLOSE_BLOCK : "",
      after: marks ? ")" : "",
      block: "sync",
    });
    const block = marks ? markedBlock(opened) : opened;
    return [awaited ? `${block} ${OPEN_BLOCK}${declare} try {` : block, awaited];
  };
  const awaitedCode = (node: TseNode, awaits: Awaits): TseNode => {
    if (node.kind !== "code") return node;
    const original = node.value;
    const closes = withoutComments(original).trimStart().startsWith("}");
    const forEach = forEachs[forEachs.length - 1];
    const closesForEach = closes && braceDepth === forEach?.depth;
    const closesMark = closes && braceDepth === markedDepths[markedDepths.length - 1];
    if (closesMark) {
      markedDepths.pop();
      const brace = withoutComments(node.value).indexOf("}") + 1;
      node = { ...node, value: `${node.value.slice(0, brace)})${node.value.slice(brace)}` };
    }
    if (closes) {
      braceDepth--;
      closeFunctions();
      braceDepth++;
      awaits = awaitsHere();
    }
    braceDepth += netBraceDepth(original);
    closeFunctions();
    const count = (): void => {
      if (brackets.length > 0) bracketed(original);
    };
    if (closesForEach) {
      count();
      forEachs.pop();
      return { ...node, value: forEachClose(node.value, forEachs.length, forEach.awaits) };
    }
    if (bodies.at(-1)?.scope === scope()) node = { ...node, value: assignedAnswers(node.value) };
    const [leading, last] = awaitedStatements(node.value, awaits);
    const withLast = (value: string): TseNode => ({ ...node, value: leading + value });
    const value = last.trimEnd();
    if (!FUNCTION_BLOCK_RE.test(value)) {
      if (brackets.length === 0) return withLast(last);
      if (!closesMark) return { ...node, value: bracketed(leading + last) };
      count();
      return withLast(last);
    }
    const marked = (value: string): string => {
      if (!takesBlock(value)) return value;
      markedDepths.push(braceDepth);
      return markedBlock(value);
    };
    if (awaits !== false) {
      const helper = awaitedBlockHelper(last);
      if (helper !== null) {
        count();
        return withLast(marked(helper) + declare);
      }
      if (isLoneForEachStatement(value)) {
        count();
        forEachs.push({ depth: braceDepth, awaits });
        return withLast(forEachOpen(value, forEachs.length - 1, awaits, declare));
      }
    }
    const calls = blockCalls(value);
    if (awaits === false) calls.starts.clear();
    if (!closesMark && (brackets.length > 0 || calls.starts.size > 0)) {
      const isStatement =
        calls.starts.size > 0 && Math.min(...calls.starts.values()) === value.search(/\S/);
      const separator = isStatement && /[^;\s]\s*$/.test(leading) ? ";" : "";
      const [block, awaited] = awaitedBlock(value, awaits, calls);
      if (awaited) bodies.push({ depth: braceDepth, scope: scope() });
      else functionDepths.push(braceDepth);
      return withLast(separator + block);
    }
    count();
    functionDepths.push(...openFunctionDepths(value).map((depth) => braceDepth - depth));
    return withLast(marked(last));
  };
  for (const node of nodes) {
    const insideBlock = innerDepths.length > 0;
    const bufRef = insideBlock ? bufvar : "_ob";
    const awaits = awaitsHere();
    if (node.kind === "blockExpr") {
      const trimmed = node.value.trim();
      if (!ARROW_BLOCK_RE.test(trimmed)) {
        throw new TseSyntaxError(
          `TSE: block-expr tag must use arrow syntax (e.g. \`(x) => {\`); function/do forms are not supported. Got: \`${trimmed}\``,
          node,
        );
      }
      const base = brackets.length;
      const opener = awaits ? withoutAwait(node.value).trimEnd() : node.value;
      const calls = blockCalls(opener);
      const wraps = awaits !== false && (calls.starts.size > 1 || calls.awaited);
      const [wrapped, awaited] = wraps ? awaitedBlock(opener, awaits, calls) : ["", false];
      if (!awaited) brackets.length = base;
      innerDepths.push(0);
      innerNodes.push(node);
      innerAwaits.push(awaits);
      innerBrackets.push(awaited ? base : null);
      if (awaited) bodies.push({ depth: braceDepth, scope: scope() });
      const block = markedBlock(opener);
      innerCallParens.push(netUnclosedParens(awaited ? opener : block));
      const value = awaited ? wrapped : awaits ? `${block}${OPEN_BODY}${declare}` : block;
      const prefix = awaits ? OPEN_CALL : undefined;
      yield { node: { ...node, value }, source: node, bufRef, awaits, prefix, raw: node.raw };
    } else if (node.kind === "code" && insideBlock) {
      const innerDepth = innerDepths[innerDepths.length - 1];
      if (BLOCK_CLOSE_RE.test(node.value) && innerDepth === 0) {
        innerDepths.pop();
        const { raw } = innerNodes.pop()!;
        const base = innerBrackets.pop()!;
        const closingParens = (node.value.match(/\)/g) ?? []).length;
        const callParens = ")".repeat(Math.max(0, innerCallParens.pop()! - closingParens));
        if (innerAwaits.pop()!) {
          const close = node.value.trim();
          let value = `${CLOSE_BODY}${close}`;
          let suffix = `${callParens}${AWAIT_CALL}`;
          if (base !== null) {
            value = bracketed(close.replace(/;\s*$/, "") + callParens);
            suffix = AWAIT_CALL;
            brackets.length = base;
            bodies.pop();
          }
          yield {
            node: { ...node, value },
            source: node,
            bufRef: innerDepths.length > 0 ? bufvar : "_ob",
            awaits: false,
            suffix,
            result: "_tseR",
            raw,
          };
        } else {
          yield { node, bufRef, awaits: false, suffix: `${callParens});` };
        }
      } else {
        innerDepths[innerDepths.length - 1] += netBraceDepth(node.value);
        yield { node: awaitedCode(node, awaits), source: node, bufRef: bufvar, awaits };
      }
    } else {
      yield { node: awaitedCode(node, awaits), source: node, bufRef, awaits };
    }
  }
  if (innerDepths.length > 0) {
    throw new TseSyntaxError(
      `TSE: ${innerDepths.length} block-expr tag(s) were never closed — missing <% } %> or <% }) %>`,
      innerNodes[0],
    );
  }
}

function emit(ast: TseAst, options: EmitJsOptions): { code: string; mappings: LineMapping[] } {
  const exprAppend = options.escapeIgnore === true ? "safeExprAppend" : "append";
  const bufvar = options.bufvar ?? "context.outputBuffer";
  const insertCmd = (bufRef: string, raw?: boolean): string =>
    options.insertCmd ?? `${bufRef}.${raw === true ? "safeExprAppend" : exprAppend}`;
  let code = "";
  const lineMappings: LineMapping[] = [];
  let genLine = 0;
  let lineStart = true;
  const push = (line: string, srcLine?: number): void => {
    if (srcLine !== undefined) {
      while (genLine < srcLine) {
        code += "\n";
        genLine += 1;
        lineStart = true;
      }
    }
    const newlines = line.match(/\n/g)?.length ?? 0;
    if (srcLine !== undefined) {
      for (let i = 0; i <= newlines; i++) {
        lineMappings.push({ genLine: genLine + i, srcLine: srcLine + i });
      }
    }
    code += (lineStart ? "" : " ") + line;
    genLine += newlines;
    lineStart = false;
  };

  push(`export default ${options.async ? "async " : ""}function render(context, localAssigns) {`);
  push(`const _ob = ${bufvar};`);
  if (options.preamble) push(options.preamble);
  for (const { node, bufRef, awaits, prefix, suffix, result, raw } of emitSteps(
    ast.nodes,
    bufvar,
    options.async,
  )) {
    if (node.kind === "blockExpr") {
      push(`${prefix ?? `${insertCmd(bufRef, raw)}(`}${node.value}`, node.srcLine);
    } else if (suffix !== undefined) {
      const append = result === undefined ? "" : ` ${insertCmd(bufRef, raw)}(${result}); }`;
      push(`${node.value.replace(/;\s*$/, "")}${suffix}${append}`, node.srcLine);
    } else {
      push(emitNode(node, exprAppend, bufRef, awaits, options), node.srcLine);
    }
  }
  code += "\n";
  if (options.postamble) code += options.postamble + " ";
  code += "return _ob;\n}\n";
  return { code, mappings: lineMappings };
}

export const YIELD_EXPR_RE = /^\s*yield(?:\s*\(([\s\S]*)\)|\s+([\s\S]*?))?\s*;?\s*$/;

function blockCall(value: string): string {
  const m = YIELD_EXPR_RE.exec(value);
  if (m === null || (m[1] === undefined && !m[2])) return value;
  return `_(${(m[1] ?? m[2]).trim()})`;
}

function emitNode(
  node: TseNode,
  exprAppend: string,
  bufRef: string,
  awaits: Awaits = false,
  { putCmd, insertCmd }: EmitJsOptions = {},
): string {
  const expr = node.kind === "expr" || node.kind === "rawExpr" ? blockCall(node.value) : node.value;
  const value = awaitedValue(expr, awaits);
  switch (node.kind) {
    case "text":
      return `${putCmd ?? `${bufRef}.safeAppend`}(${JSON.stringify(node.value)});`;
    case "code": {
      const t = node.value.trimEnd();
      return (
        (awaits ? awaitFlowReads(node.value) : node.value) +
        (node.continues || t.endsWith(";") || t.endsWith("{") || t.endsWith("}") ? "" : ";")
      );
    }
    case "expr":
      return `${insertCmd ?? `${bufRef}.${exprAppend}`}(${value});`;
    case "rawExpr":
      return `${insertCmd ?? `${bufRef}.safeExprAppend`}(${value});`;
    case "blockExpr":
      throw new Error(
        "unreachable: blockExpr nodes are handled in the emit() loop, not emitNode()",
      );
  }
}
