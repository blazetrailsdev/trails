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

function codeMask(
  code: string,
  comments: boolean[] = [],
  literals = new Map<number, number>(),
): boolean[] {
  const starts: number[] = [];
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
        literals.set(i, starts.pop()!);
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
      starts.push(i);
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
  "_tseA = (",
  "; ",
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
  OPEN_ANSWER,
  SEPARATOR,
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

const CONTINUES_AFTER_RE =
  /(?:^|[^+])\+$|(?:^|[^-])-$|(?:^|[^\w$)\]])!$|[*/%&|^=<>~?:,.([{]$|(?<![\w$.])(?:extends|implements)$/;
const CONTINUES_BEFORE_RE =
  /^(?:[*/%&|^=<>?:,.()[\]{}`]|\+(?!\+)|-(?!-)|!=|(?:in|instanceof|extends|implements)\b)/;

function maskedCode(value: string, mask: boolean[], comments: boolean[]): string {
  const masked = (ch: string, i: number): string => {
    if (mask[i] || ch === "\n") return mask[i] || comments[i] ? ch : "§";
    if (comments[i]) return " ";
    return ch === "{" && value[i - 1] === "$" ? "," : "§";
  };
  return value.split("").map(masked).join("");
}

function statementEnds(value: string, mask: boolean[], comments: boolean[]): number[] {
  const ends: number[] = [];
  const text = withoutComments(value);
  const code = maskedCode(value, mask, comments);
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    if (!mask[i]) continue;
    const ch = value[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
    if (depth !== 0) continue;
    if (ch === ";") ends.push(i);
    if (ch !== "\n") continue;
    const before = code.slice(0, i).trimEnd();
    const after = text.slice(i).trimStart();
    if (after === "" || before.endsWith(";")) continue;
    const isTyped = before.endsWith(">") && typeArgumentsStart(before, before.length - 1) !== null;
    if ((!isTyped && CONTINUES_AFTER_RE.test(before)) || CONTINUES_BEFORE_RE.test(after)) continue;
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
  const { mask, comments, closed, opened, code } = scanned(value);
  const text = withoutComments(value);
  const ends = new Set(statementEnds(value, mask, comments));
  let hasClosed = false;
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
      const isBlock =
        ch === "{" &&
        (BLOCK_OPEN_RE.test(text.slice(0, i)) || opensFunction(code, opened, i) === "async");
      if (close !== undefined) {
        i = close;
        if (isBlock && STATEMENT_AFTER_BRACE_RE.test(text.slice(close + 1))) cut(close + 1);
      } else if (isBlock) cut(i + 1);
    } else if (/[)\]}]/.test(ch)) {
      hasClosed = true;
      if (ch === "}") cut(i);
      const length = statementAfterClose(text.slice(i + 1), ch === "}");
      if (length !== -1) cut(i + 1 + length);
    } else if (ch === "\n" && hasClosed && ends.has(i)) {
      hasClosed = false;
      cut(i);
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

function enclosing(code: string, opened: Map<number, number>): number {
  let at = code.length - 1;
  while (at >= 0 && (opened.has(at) || !/[([{]/.test(code[at]))) at = (opened.get(at) ?? at) - 1;
  return at;
}

function isObject(code: string, opened: Map<number, number>, brace: number): boolean {
  const head = code.slice(0, brace);
  if (code[brace] !== "{" || isOperandNext(head, opened)) return code[brace] === "{";
  return /[\w$§\]]\s*:\s*$/.test(head) && isObject(code, opened, enclosing(head, opened));
}

const CONTROL_RE = /(?<![\w$.])(?:if|for|for\s+await|while|switch|catch|with)\s*$/;

const DECLARED_TYPES = [/[\w$*§\]]\s*$/, /^;/] as const;

function typeArgumentsStart(
  text: string,
  close: number,
  word: RegExp = /[\w$]\s*$/,
  stop: RegExp = /^(?:;|&&|\|\||=(?!>)|\?)/,
): number | null {
  let depth = 0;
  let nested = 0;
  for (let i = close; i >= 0; i--) {
    if (/[)\]}]/.test(text[i])) nested++;
    if (/[([{]/.test(text[i]) && nested-- === 0) return null;
    if (nested === 0 && stop.test(text.slice(i, i + 2))) return null;
    if (text[i] === ">" && text[i - 1] !== "=") depth++;
    if (text[i] !== "<" || --depth > 0) continue;
    return nested === 0 && word.test(text.slice(0, i)) ? i : null;
  }
  return null;
}

const OPERAND_KEYWORD_RE =
  /(?<![\w$.])(?:return|typeof|instanceof|in|of|delete|void|throw|case|yield|await|extends)$/;

function isOperandNext(code: string, opened: Map<number, number>): boolean {
  const head = code.trimEnd();
  if (head.endsWith(":")) {
    let colons = 0;
    for (let at = head.length - 2; at >= 0 && !/[;([{]/.test(head[at]); at--) {
      at = opened.get(at) ?? at;
      if (head[at] === ":") colons++;
      if (head[at] !== "?" || /[.?:]/.test(head[at + 1]) || head[at - 1] === "?") continue;
      if (colons-- === 0) return true;
    }
    return false;
  }
  if (head.endsWith(">") && !head.endsWith("=>")) {
    const cast = typeArgumentsStart(head, head.length - 1, /$/, /^(?:;|&&|\|\|)/);
    return cast === null || isOperandNext(head.slice(0, cast), opened);
  }
  return /[^>{]$/.test(head) && (CONTINUES_AFTER_RE.test(head) || OPERAND_KEYWORD_RE.test(head));
}

function classStart(code: string, opened: Map<number, number>, brace: number): number | null {
  let depth = 0;
  for (let at = brace - 1; at >= 0; at--) {
    const open = opened.get(at);
    if (code[at] === "}" && depth === 0 && !isOperandNext(code.slice(0, open), opened)) {
      const inner = open === undefined ? null : classStart(code, opened, open);
      if (inner === null || !/(?<![\w$.])extends\s*$/.test(code.slice(0, inner))) return null;
      at = inner;
      continue;
    }
    if (open !== undefined) at = open;
    else if (/[([{]/.test(code[at]) || (depth === 0 && /[;=]/.test(code[at]))) return null;
    else if (code[at] === ">" && code[at - 1] !== "=") depth++;
    else if (code[at] === "<" && --depth < 0) return null;
    const isClass = depth === 0 && /^class(?![\w$]|\s*[:,=(])/.test(code.slice(at, brace));
    if (isClass && !/[\w$.]/.test(code[at - 1] ?? "")) return at;
  }
  return null;
}

function opensFunction(
  code: string,
  opened: Map<number, number>,
  brace: number,
): "sync" | "async" | null {
  const head = code.slice(0, brace).trimEnd();
  if (head.endsWith("=>") || classStart(code, opened, brace) !== null) return "sync";
  let close = head.length - 1;
  if (head[close] !== ")") {
    for (; close >= 0 && !/[;=?]/.test(head[close]); close--) {
      const group = opened.get(close);
      if (group !== undefined) close = group;
      else if (/[([{]/.test(head[close])) return null;
      if (head[close] === ":" && /\)\s*$/.test(head.slice(0, close))) break;
    }
    if (head[close] !== ":" || head.slice(close + 1).trim() === "") return null;
    close = head.slice(0, close).trimEnd().length - 1;
  }
  let name = head.slice(0, opened.get(close) ?? 0).trimEnd();
  if (name.endsWith(">"))
    name = name
      .slice(0, typeArgumentsStart(name, name.length - 1, ...DECLARED_TYPES) ?? 0)
      .trimEnd();
  if (/(?<![\w$.])function\s*\*?\s*[\w$]*$/.test(name)) return "sync";
  if (!/[\w$\]§]$/.test(name)) return null;
  const outer = enclosing(name, opened);
  const isMember = isObject(code, opened, outer) || classStart(code, opened, outer) !== null;
  const isStatement = CONTROL_RE.test(name) || /(?<![\w$.])case\s[^;:{}]*$/.test(name);
  if (!isMember && (isStatement || code.slice(head.length, brace).includes("\n"))) return null;
  return /(?<![\w$.])async\s*\*?\s*(?:#?[\w$]+|§+|\[[^\]]*\])$/.test(name) ? "async" : "sync";
}

function openFunctions(value: string): { depth: number; awaits: boolean }[] {
  const open = openBraces(value);
  const { opened, code } = scanned(value);
  return open.flatMap((index, i) => {
    const kind = opensFunction(code, opened, index);
    return kind === null ? [] : [{ depth: open.length - 1 - i, awaits: kind === "async" }];
  });
}

function scanned(value: string) {
  const comments: boolean[] = [];
  const literals = new Map<number, number>();
  const mask = codeMask(value, comments, literals);
  const closed = closedBrackets(value, mask);
  for (const [close, open] of literals) closed.set(open, close);
  const opened = new Map([...closed].map(([open, close]) => [close, open]));
  const code = maskedCode(value, mask, comments);
  return { mask, comments, closed, opened, code };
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
  /(?<![\w$]|(?<!\.\.)\.)(?:if|for|while|switch|catch|with|function|return|typeof|void|delete|throw|new|await|async|yield|case|do|else|in|of|instanceof)$/;

const ANSWER_READER_RE =
  /\.\s*(?:map|flatMap|filter|some|every|find|findIndex|findLast|findLastIndex|reduce|reduceRight|sort|toSorted|from|replace|replaceAll)\s*(?:<[^()]*>\s*)?(?:\?\.|!)?\s*$/;

const ENDS_AT_LINE_RE =
  /(?<![\w$.])(?:(?:let|var)\s(?:[^\n;]*,)?[^\n;=()]*|const\s[^\n;=()]*:[^\n;=()]*|(?:as|satisfies)\s[^\n;()]*|type\s[^\n;]*|(?:break|continue)[^\n;]*)$/;

interface Callee {
  start: number;
  optional: boolean;
}

function callee(text: string, opened: Map<number, number>, paren: number): Callee | null {
  let head = text.slice(0, paren).trimEnd();
  let optional = false;
  let constructed = false;
  const drop = (end: number): void => {
    head = head.slice(0, end).trimEnd();
  };
  const dropped = (suffix: string): boolean => {
    if (!head.endsWith(suffix)) return false;
    drop(-suffix.length);
    return true;
  };
  for (;;) {
    if (dropped("?.")) optional = true;
    dropped("!");
    if (head.endsWith(">")) {
      const types = typeArgumentsStart(head, head.length - 1);
      if (types === null) return null;
      drop(types);
    }
    const group = opened.get(head.length - 1);
    if (group !== undefined) {
      const [isCall, isIndex] = [head.endsWith(")"), head.endsWith("]")];
      const before = text.slice(0, group).trimEnd();
      const types = before.endsWith(">") && typeArgumentsStart(before, before.length - 1) !== null;
      const follows = /(?:[\w$)\]§]!?|\?\.)$/.test(before) || types;
      const brace = opened.get(before.replace(/!$/, "").length - 1);
      const isBroken = text.slice(before.length, group).includes("\n");
      const isEnded =
        isBroken && (types || ENDS_AT_LINE_RE.test(text.slice(0, brace ?? before.length)));
      const indexes = isIndex && brace !== undefined && !isEnded && isObject(text, opened, brace);
      if (/\}!?$/.test(before) && !isBroken && !indexes) return null;
      head = text.slice(0, group);
      if (isCall && CONTROL_RE.test(before)) return null;
      const isHeader = CONTROL_RE.test(before.slice(0, opened.get(before.length - 1) ?? 0));
      if ((follows || indexes) && !isHeader && !NOT_CALLEE_RE.test(before)) {
        if (isEnded) return null;
        head = before;
        constructed ||= isCall;
        continue;
      }
    } else {
      const word = /[\w$§]+$/.exec(head);
      if (word === null || NOT_CALLEE_RE.test(head)) return null;
      head = head.slice(0, word.index);
    }
    const dot = /(?<!\.)([?!]?)\.\s*$/.exec(head);
    if (dot === null) break;
    optional ||= dot[1] === "?";
    drop(dot.index);
  }
  const constructor = /(?<![\w$]|(?<!\.\.)\.)new\s*$/.exec(head);
  if (constructor === null) return { start: head.length, optional };
  return constructed ? { start: constructor.index, optional } : null;
}

interface BlockCalls {
  callees: Map<number, Callee>;
  readers: Set<number>;
  awaited: boolean;
  sync: boolean;
  isStatement: boolean;
}

function blockCalls(value: string): BlockCalls {
  const { mask, closed, opened, code } = scanned(value);
  const calls: BlockCalls = {
    callees: new Map(),
    readers: new Set(),
    awaited: false,
    sync: false,
    isStatement: false,
  };
  let level = "";
  const isConcise = (): boolean => {
    for (let types = ""; types !== level;) {
      types = level;
      level = level.replace(/(?<=[\w$])<(?:=>|[^<>])*>/g, "");
    }
    return /=>/.test(level.slice(level.search(/[^,;]*$/)));
  };
  for (let i = 0; i < value.length - 1; i++) {
    const close = closed.get(i);
    if (close !== undefined) {
      level += "()";
      i = close;
    } else if (mask[i] && /[([{]/.test(value[i])) {
      if (isConcise() || (value[i] === "{" && opensFunction(code, opened, i) !== null)) {
        calls.sync = true;
      }
      const called = value[i] === "(" && !calls.sync ? callee(code, opened, i) : null;
      if (called !== null) {
        calls.callees.set(i, called);
        calls.awaited ||= /(?<![\w$.])await\s*$/.test(code.slice(0, called.start));
        calls.isStatement ||= code.slice(0, called.start).trim() === "";
        if (ANSWER_READER_RE.test(code.slice(0, i))) calls.readers.add(i);
      }
      level = "";
    } else level += code[i];
  }
  level = level.replace(/=>\s*$/, "");
  if (isConcise() || /(?<![\w$])function\s*\*/.test(level)) calls.sync = true;
  return calls;
}

const PARAMETERS_END_RE = /^(?:\s*=>|[^\S\n]*\{|\s*:\s*[\w$[][^?;(){}=]*(?:=>|\{))/;

function inParameters(value: string, nodes: TseNode[], index: number): boolean {
  const mask = codeMask(value);
  const closed = closedBrackets(value, mask);
  const open: boolean[] = [];
  for (let i = 0; i < value.length; i++) {
    if (mask[i] && /[([{]/.test(value[i]) && !closed.has(i)) {
      open.push(value[i] === "(" && !CONTROL_RE.test(value.slice(0, i)));
    }
  }
  for (let at = index + 1; at < nodes.length; at++) {
    const node = nodes[at];
    if (node.kind === "text") continue;
    const nodeMask = codeMask(node.value);
    for (let i = 0; i < node.value.length; i++) {
      if (!nodeMask[i]) continue;
      if (/[([{]/.test(node.value[i])) open.push(false);
      else if (/[)\]}]/.test(node.value[i])) {
        if (open.pop() && PARAMETERS_END_RE.test(node.value.slice(i + 1))) return true;
        if (open.length === 0) return false;
      }
    }
  }
  return false;
}

function separatorAfter(leading: string): string {
  const { code, opened } = scanned(leading);
  const text = code.trimEnd();
  const isHeader = CONTROL_RE.test(text.slice(0, opened.get(text.length - 1) ?? 0));
  return isHeader || /(?<![\w$.])(?:else|do)$/.test(text) ? "" : SEPARATOR;
}

function statementEnd(value: string, start: number): number | null {
  const { mask, comments } = scanned(value);
  const rest = value.slice(start);
  const [found] = statementEnds(rest, mask.slice(start), comments.slice(start));
  let end = start + (found ?? rest.length);
  let depth = 0;
  for (let at = start; at < end; at++) {
    if (mask[at] && /[([{]/.test(value[at])) depth++;
    else if (mask[at] && /[)\]}]/.test(value[at]) && --depth < 0) end = at;
  }
  return depth > 0 ? null : withoutComments(value).slice(0, end).trimEnd().length;
}

function assignedAnswers(value: string): [value: string, isOpen: boolean] {
  const { mask, closed, opened, code } = scanned(value);
  const chars = [...value.split(""), ""];
  let isOpen = false;
  for (let i = 0; i < value.length; i++) {
    if (!mask[i]) continue;
    if (value[i] === "{" && opensFunction(code, opened, i) !== null) i = closed.get(i) ?? i;
    const answer = /^return(?![\w$])[^\S\n]*(?=[^\s;}:])/.exec(code.slice(i));
    if (answer === null || /[\w$.]/.test(value[i - 1] ?? "")) continue;
    const start = i + answer[0].length;
    const end = statementEnd(value, start);
    chars[start] = `${answer[0] === "return" ? " " : ""}${OPEN_ANSWER}${chars[start]}`;
    if (end === null) isOpen = true;
    else chars[end] = `)${chars[end]}`;
  }
  return [chars.join(""), isOpen];
}

const SETTLES_RE =
  /^\s*!?\s*(?:\??\.\s*(?:then|catch|finally)|(?:\?\.\s*)?\[\s*(["'`])(?:then|catch|finally)\1\s*\])\s*(?=[<(])/;

function settledCall(after: string): number | null {
  const at = SETTLES_RE.exec(after)?.[0].length;
  if (at === undefined || after[at] === "(") return at ?? null;
  for (const { index } of after.matchAll(/>(?=\s*\()/g)) {
    if (typeArgumentsStart(after, index, /$/) === at) return after.indexOf("(", index);
  }
  return null;
}

interface Bracket {
  before: string;
  after: string;
  optional: boolean;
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
  const functionDepths: { depth: number; awaits: boolean }[] = [];
  const bodies: { depth: number; scope: string }[] = [];
  const forEachs: { depth: number; awaits: Awaits }[] = [];
  const markedDepths: number[] = [];
  const brackets: Bracket[] = [];
  const answers: number[] = [];
  const scope = (): string => [innerDepths, forEachs, functionDepths].map((s) => s.length).join();
  const awaitsHere = (): Awaits =>
    async === true &&
    functionDepths.at(-1)?.awaits !== false &&
    innerAwaits.every((a) => a) &&
    (innerDepths.length > 0 || bodies.length > 0 ? "thenable" : true);
  const closeFunctions = (): void => {
    while (braceDepth < (functionDepths.at(-1)?.depth ?? -Infinity)) functionDepths.pop();
    while (braceDepth < (bodies.at(-1)?.depth ?? -Infinity)) bodies.pop();
  };
  const bracketed = (value: string, awaits: Awaits = false, calls?: BlockCalls): string => {
    const mask = codeMask(value);
    const text = withoutComments(value);
    const starts = new Set([...(calls?.callees.values() ?? [])].map(({ start }) => start));
    let chained: [at: number, code: string] | null = null;
    let answered: number | null = null;
    let settles: [at: number, bracket: Bracket] | null = null;
    const [open, close] =
      awaits === "thenable"
        ? [OPEN_THENABLE_CALL, CLOSE_THENABLE_CALL]
        : [OPEN_AWAITED_CALL, CLOSE_AWAITED_CALL];
    let out = "";
    for (let i = 0; i <= value.length; i++) {
      if (answered === i) {
        out += ")";
        brackets.length = answers.pop()!;
      }
      if (i === value.length) break;
      if (starts.has(i)) out += open;
      if (chained?.[0] === i) out += chained[1];
      if (mask[i] && /[)\]}]/.test(value[i])) {
        const bracket = brackets.pop();
        const after = text.slice(i + 1);
        out += `${bracket?.before ?? ""}${value[i]}`;
        const settled = bracket?.block === "awaited" ? settledCall(after) : null;
        if (settled !== null) settles = [i + 1 + settled, bracket!];
        else out += bracket?.after ?? "";
        const chain = /^\s*!?\s*(?=(\.|[[(]))/.exec(after);
        if (bracket?.optional && settles === null && chain !== null) {
          chained = [i + 1 + chain[0].length, chain[1] === "." ? "?" : "?."];
        }
        if (answers.at(-1) === brackets.length - 1) answered = statementEnd(value, i + 1);
        continue;
      }
      out += value[i];
      if (!mask[i] || !/[([{]/.test(value[i])) continue;
      if (settles?.[0] === i) {
        brackets.push(settles[1]);
        settles = null;
        continue;
      }
      const called = calls?.callees.get(i);
      const name = /(?:([\w$]+)|[)\]])\s*$/.exec(value.slice(0, i));
      brackets.push({
        before: "",
        after: called !== undefined ? close : "",
        optional: called?.optional === true,
        takesBlock: value[i] === "(" && (called ?? name) !== null && name?.[1] !== "forEach",
        block: calls?.readers.has(i) ? "sync" : called !== undefined ? "awaited" : null,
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
    const awaited = awaits !== false && !calls.sync && call?.block === "awaited";
    const marks = ARROW_BLOCK_RE.test(value) && brackets.at(-2)?.takesBlock === true;
    Object.assign(body, {
      before: awaited ? CLOSE_BLOCK : "",
      after: marks ? ")" : "",
      block: "sync",
    });
    const block = marks ? markedBlock(opened) : opened;
    return [awaited ? `${block} ${OPEN_BLOCK}${declare} try {` : block, awaited];
  };
  const awaitedCode = (node: TseNode, awaits: Awaits, index: number): TseNode => {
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
    if (bodies.at(-1)?.scope === scope()) {
      const [value, isOpen] = assignedAnswers(node.value);
      if (isOpen) answers.push(brackets.length);
      node = { ...node, value };
    }
    const [leading, last] = awaitedStatements(node.value, awaits);
    const withLast = (value: string): TseNode => ({ ...node, value: leading + value });
    const value = last.trimEnd();
    if (!FUNCTION_BLOCK_RE.test(value)) {
      const functions = openFunctions(original);
      functionDepths.push(...functions.map((f) => ({ ...f, depth: braceDepth - f.depth })));
      if (functions.at(-1)?.awaits === true && value.endsWith("{")) {
        count();
        return withLast(value + declare);
      }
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
    calls.sync ||= calls.callees.size > 0 && inParameters(value, nodes, index);
    for (const reader of calls.readers) calls.callees.delete(reader);
    if (awaits === false || calls.sync) calls.callees.clear();
    const functions = openFunctions(original);
    if (!closesMark && (brackets.length > 0 || calls.callees.size > 0)) {
      const separator = calls.callees.size > 0 && calls.isStatement ? separatorAfter(leading) : "";
      const [block, awaited] = awaitedBlock(value, awaits, calls);
      if (awaited) bodies.push({ depth: braceDepth, scope: scope() });
      else functionDepths.push(...functions.map((f) => ({ ...f, depth: braceDepth - f.depth })));
      return withLast(separator + block);
    }
    count();
    functionDepths.push(...functions.map((f) => ({ ...f, depth: braceDepth - f.depth })));
    return withLast(marked(last));
  };
  for (const [index, node] of nodes.entries()) {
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
      calls.sync ||= inParameters(opener, nodes, index);
      const wraps =
        awaits !== false &&
        !calls.sync &&
        openBraces(opener).length === 1 &&
        (calls.callees.size > 1 || calls.awaited || calls.readers.size > 0);
      calls.readers.clear();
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
        yield { node: awaitedCode(node, awaits, index), source: node, bufRef: bufvar, awaits };
      }
    } else {
      yield { node: awaitedCode(node, awaits, index), source: node, bufRef, awaits };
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
