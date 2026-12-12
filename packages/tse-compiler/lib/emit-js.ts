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
  /^(?!(?:if|for|while|switch|return|const|let|var|await|new|function|typeof|void)\b)[\w$]+\(/;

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

function codeMask(code: string): boolean[] {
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
      while (i < code.length && code[i] !== "\n") i++;
    } else if (ch === "/" && next === "*") {
      const end = code.indexOf("*/", i + 2);
      i = end === -1 ? code.length : end + 2;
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

export interface EmitStep {
  node: TseNode;
  source?: TseNode;
  bufRef: string;
  awaits: boolean;
  suffix?: string;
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

function awaitedCall(value: string, mask: boolean[], start: number, end: number): string {
  const segment = value.slice(start, end);
  const m = STATEMENT_CALL_RE.exec(segment);
  if (m === null || m[2] !== undefined) return segment;
  const close = closingParen(value, mask, start + m[0].length - 1);
  if (close === -1 || close >= end) return segment;
  const tail = [...value.slice(close + 1, end)].filter((_, i) => mask[close + 1 + i]).join("");
  if (!/^\s*$/.test(tail)) return segment;
  return `${m[1]}await ${segment.slice(m[1].length)}`;
}

function awaitedBlockCall(node: TseNode, awaits: boolean): TseNode {
  if (node.kind !== "code" || !awaits) return node;
  const value = node.value;
  const mask = codeMask(value);
  if (FUNCTION_BLOCK_RE.test(value.trimEnd())) {
    const m = STATEMENT_CALL_RE.exec(value);
    if (m === null || !ASYNC_BLOCK_HELPER_RE.test(m[3])) return node;
    if (closingParen(value, mask, m[0].length - 1) !== -1) return node;
    const awaited = m[2] === undefined ? `${m[1]}await ${value.slice(m[1].length)}` : value;
    return { ...node, value: asyncBlock(awaited) };
  }
  let out = "";
  let start = 0;
  let depth = 0;
  for (let i = 0; i <= value.length; i++) {
    if (i < value.length) {
      if (!mask[i]) continue;
      const ch = value[i];
      if (ch === "(" || ch === "[" || ch === "{") depth++;
      else if (ch === ")" || ch === "]" || ch === "}") depth--;
      if (ch !== ";" || depth !== 0) continue;
    }
    out += awaitedCall(value, mask, start, i) + (i < value.length ? ";" : "");
    start = i + 1;
  }
  return out === value ? node : { ...node, value: out };
}

export function* emitSteps(
  nodes: TseNode[],
  bufvar: string,
  async: boolean | undefined,
): Generator<EmitStep> {
  const innerDepths: number[] = [];
  const innerCallExprParens: number[] = [];
  const innerAwaits: boolean[] = [];
  let braceDepth = 0;
  const functionDepths: number[] = [];
  const forEachDepths: number[] = [];
  const trackFunctions = (node: TseNode, awaits: boolean, awaitedBlock = false): TseNode => {
    if (node.kind !== "code" || async !== true) return node;
    const closesForEach =
      forEachDepths.length > 0 &&
      braceDepth === forEachDepths[forEachDepths.length - 1] &&
      BLOCK_CLOSE_RE.test(node.value);
    braceDepth += netBraceDepth(node.value);
    while (functionDepths.length > 0 && braceDepth < functionDepths[functionDepths.length - 1]) {
      functionDepths.pop();
    }
    if (closesForEach) {
      const queue = `_tseQ${forEachDepths.length - 1}`;
      forEachDepths.pop();
      return {
        ...node,
        value: node.value.replace(/\}\s*\)\s*;?/, `})().then(() => {}); }); await ${queue}; }`),
      };
    }
    const value = node.value.trimEnd();
    if (!FUNCTION_BLOCK_RE.test(value) || awaitedBlock) return node;
    if (awaits) {
      if (isLoneForEachStatement(value)) {
        const queue = `_tseQ${forEachDepths.length}`;
        forEachDepths.push(braceDepth);
        return {
          ...node,
          value: `{ let ${queue} = (async () => {})(); await ${value.trimStart()} ${queue} = (async () => { await ${queue};`,
        };
      }
      if (isLoneCallWithBlock(value)) {
        const leading = /^\s*/.exec(node.value)![0];
        return { ...node, value: `${leading}await ${asyncArrow(value.slice(leading.length))}` };
      }
    }
    functionDepths.push(braceDepth);
    return node;
  };
  for (const node of nodes) {
    const insideBlock = innerDepths.length > 0;
    const bufRef = insideBlock ? bufvar : "_ob";
    const awaits = async === true && functionDepths.length === 0 && innerAwaits.every((a) => a);
    if (node.kind === "blockExpr") {
      const trimmed = node.value.trim();
      if (!ARROW_BLOCK_RE.test(trimmed)) {
        throw new Error(
          `TSE: block-expr tag must use arrow syntax (e.g. \`(x) => {\`); function/do forms are not supported. Got: \`${trimmed}\``,
        );
      }
      innerDepths.push(0);
      innerAwaits.push(awaits);
      const value = markedBlock(awaits ? asyncArrow(node.value) : node.value);
      innerCallExprParens.push(netUnclosedParens(value) + (awaits ? 1 : 0));
      yield { node: { ...node, value }, bufRef, awaits };
    } else if (node.kind === "code" && insideBlock) {
      const innerDepth = innerDepths[innerDepths.length - 1];
      if (BLOCK_CLOSE_RE.test(node.value) && innerDepth === 0) {
        innerDepths.pop();
        innerAwaits.pop();
        const callExprParens = innerCallExprParens.pop()!;
        const closingParens = (node.value.match(/\)/g) ?? []).length;
        const suffix = ")".repeat(Math.max(0, 1 + callExprParens - closingParens)) + ";";
        yield { node, bufRef, awaits: false, suffix };
      } else {
        innerDepths[innerDepths.length - 1] += netBraceDepth(node.value);
        const step = awaitedBlockCall(node, awaits);
        const tracked = trackFunctions(node, awaits, step !== node);
        yield { node: step !== node ? step : tracked, source: node, bufRef: bufvar, awaits };
      }
    } else {
      const step = awaitedBlockCall(node, awaits);
      const tracked = trackFunctions(node, awaits, step !== node);
      yield { node: step !== node ? step : tracked, source: node, bufRef, awaits };
    }
  }
  if (innerDepths.length > 0) {
    throw new Error(
      `TSE: ${innerDepths.length} block-expr tag(s) were never closed — missing <% } %> or <% }) %>`,
    );
  }
}

function emit(ast: TseAst, options: EmitJsOptions): { code: string; mappings: LineMapping[] } {
  const exprAppend = options.escapeIgnore === true ? "safeExprAppend" : "append";
  const bufvar = options.bufvar ?? "context.outputBuffer";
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
  for (const { node, bufRef, awaits, suffix } of emitSteps(ast.nodes, bufvar, options.async)) {
    if (node.kind === "blockExpr") {
      const insertCmd = options.insertCmd ?? `${bufRef}.${exprAppend}`;
      push(`${insertCmd}(${awaits ? "await (" : ""}${node.value}`, node.srcLine);
    } else if (suffix !== undefined) {
      push(`${node.value.replace(/;\s*$/, "")}${suffix}`, node.srcLine);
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
  awaits = false,
  { putCmd, insertCmd }: EmitJsOptions = {},
): string {
  const expr = node.kind === "expr" || node.kind === "rawExpr" ? blockCall(node.value) : node.value;
  const value = awaits ? `await (${awaitFlowReads(expr)})` : expr;
  switch (node.kind) {
    case "text":
      return `${putCmd ?? `${bufRef}.safeAppend`}(${JSON.stringify(node.value)});`;
    case "code": {
      const t = node.value.trimEnd();
      return (
        (awaits ? awaitFlowReads(node.value) : node.value) +
        (t.endsWith(";") || t.endsWith("{") || t.endsWith("}") ? "" : ";")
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
