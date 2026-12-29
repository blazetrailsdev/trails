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

const AWAITABLE_CALL_RE =
  /^(?:await\s+)?(?!(?:if|for|while|switch|return|const|let|var|await|new|function|typeof|void)\b)[\w$]+\(/;

function isLoneCallWithBlock(value: string): boolean {
  const code = value.trim();
  if (!ARROW_BLOCK_RE.test(code) || !AWAITABLE_CALL_RE.test(code)) return false;
  const mask = codeMask(code);
  const lastArrow = code.lastIndexOf("=>");
  let depth = 0;
  for (let i = 0; i < code.length; i++) {
    if (!mask[i]) continue;
    const ch = code[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth--;
    if (depth <= 0 && i >= code.indexOf("(")) return false;
    if (i === lastArrow && depth !== 1) return false;
  }
  return depth === 2;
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
];

const [DECLARE_VALUE, ASSIGN_VALUE, AWAIT_VALUE, OPEN_CALL, OPEN_BODY] = INSERTIONS;
const CLOSE_BODY =
  "} catch (_tseE) { _tseF++; throw _tseE; } finally { _tseN--; } })(); _tseB.add(_tseP); return _tseP; ";
const awaitCall = (unfinished: string): string =>
  `; if (typeof _tseR?.then === "function") _tseR = await _tseR; else if (${unfinished} > 0) await globalThis.Promise.all(_tseB); } catch (_tseE) { void globalThis.Promise.allSettled(_tseB); throw _tseE; }`;
const AWAIT_CALL = awaitCall("_tseN + _tseF");
const AWAIT_SETTLED_CALL = awaitCall("_tseN");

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
  const text = [...value].map((ch, i) => (comments[i] ? " " : ch)).join("");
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

function forEachOpen(value: string, index: number, awaits: Awaits): string {
  const queue = `_tseQ${index}`;
  const seed = `${queue} = (async () => {})()`;
  if (awaits !== "thenable") {
    return `{ let ${seed}; await ${value.trimStart()} ${queue} = (async () => { await ${queue};`;
  }
  const pending = `_tseN${index}`;
  return `{ let ${seed}, ${pending} = 0; ${ASSIGN_VALUE}${value.trimStart()} ${queue} = (async (_tseP = ${queue}) => { ${DECLARE_VALUE} if (${pending}++ > 0) await _tseP; try {`;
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
  return [...value].map((ch, i) => (comments[i] && ch !== "\n" ? " " : ch)).join("");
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
  if (node.kind === "expr" || node.kind === "blockExpr") return splitBlockExpr(node);
  if (node.kind !== "code") return [node];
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

function splitBlockExpr(node: TseNode): TseNode[] {
  const { value } = node;
  const open = openBraces(value).find((at) => FUNCTION_BLOCK_RE.test(value.slice(0, at + 1)));
  if (open === undefined || withoutComments(value.slice(open + 1)).trim() === "") return [node];
  const rest: TseNode = { ...slicedNode(node, open + 1), kind: "code" };
  return [{ ...slicedNode(node, 0, open + 1), kind: "blockExpr" }, ...splitBlocks(rest)];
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

function blockCallIsAwaited(value: string): boolean {
  const mask = codeMask(value);
  const text = withoutComments(value);
  const closed = closedBrackets(value, mask);
  for (let i = 0; i < value.length; i++) {
    if (!mask[i] || value[i] !== "(" || closed.has(i)) continue;
    if (/(?<![\w$.])await\s+[\w$.?]+\s*$/.test(text.slice(0, i))) return true;
  }
  return false;
}

export function* emitSteps(
  nodes: TseNode[],
  bufvar: string,
  async: boolean | undefined,
): Generator<EmitStep> {
  const innerDepths: number[] = [];
  const innerNodes: TseNode[] = [];
  const innerCallParens: number[] = [];
  const innerAwaits: Awaits[] = [];
  const innerSettled: boolean[] = [];
  let braceDepth = 0;
  const functionDepths: number[] = [];
  const thenableDepths: number[] = [];
  const forEachs: { depth: number; awaits: Awaits }[] = [];
  const markedDepths: number[] = [];
  const callDepths: number[] = [];
  const closeBelow = (depths: number[]): void => {
    while (depths.length > 0 && braceDepth < depths[depths.length - 1]) depths.pop();
  };
  const awaitedCode = (node: TseNode, awaits: Awaits): TseNode => {
    if (node.kind !== "code") return node;
    const closes = withoutComments(node.value).trimStart().startsWith("}");
    const forEach = forEachs[forEachs.length - 1];
    const closesForEach = closes && braceDepth === forEach?.depth;
    const closesCall = closes && braceDepth === callDepths[callDepths.length - 1];
    if (closes && braceDepth === markedDepths[markedDepths.length - 1]) {
      markedDepths.pop();
      const brace = withoutComments(node.value).indexOf("}") + 1;
      node = { ...node, value: `${node.value.slice(0, brace)})${node.value.slice(brace)}` };
    }
    braceDepth += netBraceDepth(node.value);
    closeBelow(functionDepths);
    closeBelow(thenableDepths);
    if (closesForEach) {
      forEachs.pop();
      return { ...node, value: forEachClose(node.value, forEachs.length, forEach.awaits) };
    }
    if (closesCall) {
      callDepths.pop();
      const close = withoutComments(node.value).trim().replace(/\s*;$/, "");
      return { ...node, value: `${CLOSE_BODY}${close}${AWAIT_CALL} }` };
    }
    const [leading, last] = awaitedStatements(node.value, awaits);
    const withLast = (value: string): TseNode =>
      leading + value === node.value ? node : { ...node, value: leading + value };
    const marked = (value: string): string => {
      if (!takesBlock(value)) return value;
      markedDepths.push(braceDepth);
      return markedBlock(value);
    };
    const value = last.trimEnd();
    if (!FUNCTION_BLOCK_RE.test(value)) return withLast(last);
    if (awaits !== false) {
      const helper = awaitedBlockHelper(last);
      if (helper !== null) return withLast(marked(helper));
      if (isLoneForEachStatement(value)) {
        forEachs.push({ depth: braceDepth, awaits });
        return withLast(forEachOpen(value, forEachs.length - 1, awaits));
      }
      if (isLoneCallWithBlock(value)) {
        thenableDepths.push(braceDepth);
        callDepths.push(braceDepth);
        const indent = /^\s*/.exec(last)![0];
        const call = marked(withoutAwait(value.slice(indent.length)));
        return withLast(`${indent}${OPEN_CALL}${call}${OPEN_BODY}`);
      }
    }
    functionDepths.push(...openFunctionDepths(value).map((depth) => braceDepth - depth));
    return withLast(marked(last));
  };
  for (const node of nodes.flatMap(splitBlocks)) {
    const insideBlock = innerDepths.length > 0;
    const bufRef = insideBlock ? bufvar : "_ob";
    const awaits: Awaits =
      async === true &&
      functionDepths.length === 0 &&
      innerAwaits.every((a) => a) &&
      (insideBlock || thenableDepths.length > 0 ? "thenable" : true);
    if (node.kind === "blockExpr") {
      const trimmed = node.value.trim();
      if (!ARROW_BLOCK_RE.test(trimmed)) {
        throw new TseSyntaxError(
          `TSE: block-expr tag must use arrow syntax (e.g. \`(x) => {\`); function/do forms are not supported. Got: \`${trimmed}\``,
          node,
        );
      }
      innerDepths.push(0);
      innerNodes.push(node);
      innerAwaits.push(awaits);
      const block = markedBlock(awaits ? withoutAwait(node.value) : node.value);
      innerCallParens.push(netUnclosedParens(block));
      innerSettled.push(blockCallIsAwaited(block));
      const value = awaits ? `${block.trimEnd()}${OPEN_BODY}` : block;
      const prefix = awaits ? OPEN_CALL : undefined;
      yield { node: { ...node, value }, source: node, bufRef, awaits, prefix };
    } else if (node.kind === "code" && insideBlock) {
      const innerDepth = innerDepths[innerDepths.length - 1];
      if (BLOCK_CLOSE_RE.test(node.value) && innerDepth === 0) {
        innerDepths.pop();
        innerNodes.pop();
        const settled = innerSettled.pop()!;
        const closingParens = (node.value.match(/\)/g) ?? []).length;
        const callParens = ")".repeat(Math.max(0, innerCallParens.pop()! - closingParens));
        if (innerAwaits.pop()!) {
          yield {
            node: { ...node, value: `${CLOSE_BODY}${node.value.trim()}` },
            source: node,
            bufRef: innerDepths.length > 0 ? bufvar : "_ob",
            awaits: false,
            suffix: `${callParens}${settled ? AWAIT_SETTLED_CALL : AWAIT_CALL}`,
            result: "_tseR",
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
  const insertCmd = (bufRef: string): string => options.insertCmd ?? `${bufRef}.${exprAppend}`;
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
  for (const { node, bufRef, awaits, prefix, suffix, result } of emitSteps(
    ast.nodes,
    bufvar,
    options.async,
  )) {
    if (node.kind === "blockExpr") {
      push(`${prefix ?? `${insertCmd(bufRef)}(`}${node.value}`, node.srcLine);
    } else if (suffix !== undefined) {
      const append = result === undefined ? "" : ` ${insertCmd(bufRef)}(${result}); }`;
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
