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
export const CONTEXT = "_tseContext";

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
  prior = "",
  substitutions = new Map<number, number>(),
): boolean[] {
  const starts: number[] = [];
  const mask = new Array<boolean>(code.length).fill(false);
  const templateDepths: number[] = [];
  const templateBraces: number[] = [];
  const open: number[] = [];
  let group: number | undefined;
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
        mask[i + 1] = true;
        templateBraces.push(i + 1);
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
      const brace = templateBraces.pop()!;
      mask[brace] = false;
      substitutions.set(brace, i);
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
    } else if (ch === "/" && isRegexStart(code, i, prev, mask, comments, prior, group)) {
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
      if (/[({]/.test(ch)) open.push(i);
      else if (/[)}]/.test(ch)) group = open.pop();
      if (!/\s/.test(ch)) prev = ch;
      i++;
    }
  }
  return mask;
}

function uncommented(code: string, comments: boolean[]): string {
  if (comments.length === 0) return code;
  return code
    .split("")
    .map((ch, i) => (comments[i] && ch !== "\n" ? " " : ch))
    .join("");
}

function startsStatement(head: string, bracket: string, whole: string): boolean {
  if (bracket === "(") return CONTROL_RE.test(head);
  const isStatement = opensBlock(head, whole) || DECLARATION_RE.test(head);
  return isStatement && !isValueNext(whole, openings(whole));
}

function isRegexStart(
  code: string,
  i: number,
  prev: string,
  mask: boolean[],
  comments: boolean[],
  prior: string,
  group?: number,
): boolean {
  if (prev === "") return !prior.endsWith("§");
  if (/[)}]/.test(prev)) {
    if (group === undefined) return false;
    const head = code.slice(0, group);
    const whole = prior + maskedCode(head, mask, comments);
    return startsStatement(uncommented(head, comments), code[group], whole);
  }
  if (prev === "+" || prev === "-") {
    const before = code.slice(0, i).trimEnd();
    return before[before.length - 2] !== prev;
  }
  if (/[(,=:[!&|?{;*%<>~^]/.test(prev)) return true;
  return REGEX_PRECEDING_KEYWORD_RE.test(code.slice(0, i).trimEnd());
}

export function netBraceDepth(code: string, prior = ""): number {
  const mask = codeMask(code, [], new Map(), prior);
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

function ownBodies({ mask, code, whole, groups }: Scanned, prior: string): Set<number> {
  const bodies = new Set<number>();
  for (let i = 0; i < code.length; i++) {
    if (!mask[i] || code[i] !== "{") continue;
    if (/^(?:sync|generator)$/.test(opensFunction(whole, groups, prior.length + i) ?? "")) {
      bodies.add(i);
    }
  }
  return bodies;
}

const MEMBER_MODIFIERS_RE =
  /^\s*(?:(?:(?:get|set|async|static|readonly|public|private|protected|override|accessor|abstract|declare)(?![\w$])|@(?:[\w$.]|\(\))+)\s*)*\*?\s*$/;

function memberHead(head: string, opened: Map<number, number>): string {
  let text = "";
  for (let at = head.length - 1; at >= 0 && !/[{}([,;]/.test(head[at]); at--) {
    const types = /(?<!=)>$/.test(head.slice(0, at + 1)) ? typeArgumentsStart(head, at) : null;
    const open = opened.get(at);
    if (types === null) text = (open === undefined ? head[at] : "()") + text;
    at = types ?? open ?? at;
  }
  return text;
}

const TYPE_NEXT_RE = /(?:[|&<,:([?]|=>|(?<![\w$.])(?:as|satisfies|extends|is|keyof|readonly))$/;

const CALL_MEMBER_RE = /:\s*(?!(?:new|import)\s*\()[\w$.]+\s*\(/;

const TYPE_ARGUMENTS_CLOSE_RE = /^[^;()]*(?<!=)>\s*\(/;

function isTypeLiteral(code: string, opened: Map<number, number>, brace: number): boolean {
  const before = code.slice(0, brace).trimEnd();
  if (!TYPE_NEXT_RE.test(before)) return false;
  if (/<$|[\w$]\s+is$/.test(before)) return true;
  let isTyped = false;
  let isSeparated = false;
  let isValue = false;
  let isArrow = false;
  let depth = 0;
  for (let at = before.length - 1; at >= 0; at--) {
    const ch = code[at];
    const open = opened.get(at);
    if (open !== undefined) at = open;
    else if (ch === "{") return isTypeLiteral(code, opened, at);
    else if (ch === ">" && code[at - 1] !== "=") depth++;
    else if (ch === ">") isArrow = true;
    else if (ch === "<" && depth > 0) depth--;
    else if (ch === "<") {
      const close = [...opened].find(([, open]) => open === brace)?.[0] ?? brace;
      const isValued = CALL_MEMBER_RE.test(code.slice(brace, close));
      if (isSeparated && !isValued && TYPE_ARGUMENTS_CLOSE_RE.test(code.slice(close))) return true;
      isSeparated = false;
    } else if (ch === "(" || ch === "[") {
      if (isTyped && !isValue) return true;
      const head = code.slice(0, at);
      const isCast = /(?<![\w$.])(?:as|satisfies)\s*$/.test(head);
      if (ch === "(" && !isCast && CALLED_RE.test(head)) isValue = true;
      isSeparated = false;
    } else if (ch === "," && depth === 0) isSeparated = true;
    else if (ch === ":" && isArrow && /\)\s*$/.test(code.slice(0, at))) isValue = true;
    else if (ch === ":" && !isSeparated) isTyped = true;
    else if (/^(?:&&|\|\||[;+*/%^!]|=(?!>)|\?(?!\s*:))/.test(code.slice(at, brace))) isValue = true;
    else if (/(?<![\w$.])extends$/.test(code.slice(0, at + 1))) isTyped = isValue = false;
    else if (/(?<![\w$.])(?:as|satisfies)$/.test(code.slice(0, at + 1))) {
      if (!/^[\w$]/.test(code.slice(at + 1))) return !isSeparated && !isTyped && !isValue;
    }
  }
  return false;
}

function propertyName(read: Scanned, prior: string, at: number): "name" | "shorthand" | null {
  const { closed, code, whole, groups, substitutions } = read;
  const rest = code.slice(at);
  const open = /^[\w$]+\s*\??\s*\(/.exec(rest);
  const close = open === null ? undefined : closed.get(at + open[0].length - 1);
  const body = close === undefined ? "" : code.slice(close + 1);
  const isField = /^[\w$]+\s*(?:\??\s*:|=(?![=>]))/.test(rest);
  const isGeneric = /^[\w$]+\s*</.test(rest);
  const isShorthand = /^[\w$]+\s*[,}]/.test(rest);
  const head = whole.slice(0, prior.length + at);
  const before = memberHead(head, groups);
  const startsLine = /\n\s*$/.test(before) && !CONTINUES_AFTER_RE.test(before.trimEnd());
  if (!startsLine && !MEMBER_MODIFIERS_RE.test(before)) return null;
  const brace = enclosing(head, groups);
  const isSubstituted = [...substitutions].some(
    ([open, close]) => open < at && at < close && prior.length + open > brace,
  );
  if (whole[brace] !== "{" || isSubstituted) return null;
  if (isField || isTypeLiteral(whole, groups, brace)) return "name";
  if (!isGeneric && !isShorthand && !/^\s*[:{]/.test(body)) return null;
  if (isObject(whole, groups, brace)) return isShorthand ? "shorthand" : "name";
  if (/^\s*:|^[^\S\n]*\{/.test(body)) return "name";
  return (isGeneric || body !== "") && classStart(whole, groups, brace) !== null ? "name" : null;
}

export function awaitFlowReads(
  code: string,
  prior = "",
  read: Scanned = scanned(code, prior),
  start = 0,
  end = code.length,
  bodies: Set<number> = ownBodies(read, prior),
  isOwnYield = /yield/.test(code) && isInGenerator(prior),
): string {
  const { mask } = read;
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
      } else if (bodies.has(i)) functionDepth = depth;
    }
    FLOW_READ_RE.lastIndex = i;
    const isRead = functionDepth === null && !(isOwnYield && code.startsWith("yield", i));
    const m = isRead ? FLOW_READ_RE.exec(code) : null;
    const property = m === null ? null : propertyName(read, prior, i);
    if (m !== null && property !== null) {
      const name = m[1] ?? m[0];
      out += property === "shorthand" ? `${name}: (await ${name})` : name;
      i += name.length;
      continue;
    }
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
        const from = i + m[0].length;
        const args = awaitFlowReads(code, prior, read, from, close, bodies, isOwnYield);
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

/** @noRailsEquivalent PERMANENT */
export type Awaits = boolean | "thenable" | "scoped" | "settled";

/** @noRailsEquivalent PERMANENT */
export const AWAITED_VALUE = "_tseV";

const TYPED_VALUE = "_tseU().v";

const IS_THENABLE = `typeof ${AWAITED_VALUE}?.then === "function"`;

const ENTER_CALL = "_tseU().o++, void globalThis.Promise.allSettled(_tseC), _tseC.clear()";

const SETTLE_CALL = "_tseU().o--, _tseU().w = _tseAll(_tseU().t, _tseC.size, _tseC), _tseC.clear()";

const CALL_RUNTIME = [
  'const _tseI = (value = Object()) => typeof value?.then === "function";',
  "const _tseIdle = (wait = Object()) => Object(wait === null ? [0] : []);",
  "const _tseWait = Object(function () { return _tseI(arguments[0]) ? [] : [[arguments[0]]]; });",
  "const _tseCell = () => { const cell = Object({ o: 0 }); return () => cell; };",
  "const _tseAll = (owner = Object(), size = 0, runs = Object()) => Object(_tseI(owner) || size === 0 ? [null] : [globalThis.Promise.all(runs)])[0];",
].join(" ");

const PENDING_RUNTIME = [
  "let _tseL = Object([]), _tseN = 0, _tseSeat = 0, _tseK = globalThis.Object.seal;",
  `let _tseStore = ${CONTEXT}().create(); const _tseShared = ${CONTEXT}().snapshot?.() !== undefined;`,
  "if (_tseShared) _tseStore = Object({ getStore: () => _tseSeat, run: (scope = 0, block = Object()) => { const outer = _tseSeat; _tseSeat = scope; try { return block(); } finally { _tseSeat = outer; } } });",
  "const _tseM = () => ++_tseN;",
  "const _tseScope = () => Object(_tseStore.getStore() ?? 0).valueOf();",
  "const _tseRun = (scope = 0, block = Object()) => Object(_tseStore).run(scope, block);",
  'const _tseOwn = typeof Object(_tseStore).enterWith === "function", _tseBegin = () => (_tseOwn || _tseShared ? _tseM() : _tseScope());',
  "const _tseOpen = (scope = 0) => { if (!_tseOwn) return 0; const self = Object({ scope, outer: _tseStore.getStore() }); Object(_tseStore).enterWith(scope); return self; };",
  "let _tseEnter = (_self = Object()) => globalThis.Object.seal, _tseLeave = _tseEnter;",
  "_tseEnter = Object((self = Object()) => function () { const outer = _tseStore.getStore(); if (self !== 0 && outer !== self.scope) { self.outer = outer; Object(_tseStore).enterWith(self.scope); } return arguments[0]; });",
  'let _tseYield = (_self = Object()) => globalThis.Error(); _tseYield = Object((self = Object()) => globalThis.Object.defineProperty(Object({}), "cause", { set: () => { _tseEnter(self)(0); } }));',
  "_tseLeave = Object((self = Object()) => function () { if (self !== 0) Object(_tseStore).enterWith(self.outer); return arguments[0]; });",
  "const _tseY = (block = Object(), start = 0, site = 0) => { const entry = Object({ block, start, site, scope: _tseScope() }); _tseL.push(entry); void globalThis.Promise.resolve().then(() => { if (!entry.helped) block.catch(() => {}); }); };",
  "_tseK = Object((call = Object()) => { const isOwner = _tseI(call.v); let start = _tseM(); for (const entry of _tseL) if (entry.site === call.s && entry.start > call.k) { entry.site = 0; entry.helped = isOwner; start = globalThis.Math.min(start, entry.start); } if (isOwner) { const block = globalThis.Promise.resolve(call.v); block.catch(() => {}); _tseL.push({ block, start, site: 0, scope: _tseScope(), owned: true }); } return call; });",
  "const _tseX = (scope = 0, value = Object(), own = Object(null), quiet = false) => { const taken = _tseL.filter((entry = Object()) => entry.start > scope && (_tseShared || scope < 0 || entry.scope === scope)); _tseL = _tseL.filter((entry = Object()) => !taken.includes(entry)); const waits = taken.filter((entry = Object()) => !entry.helped).map((entry = Object()) => (quiet || entry.site !== 0 || (entry.owned && _tseI(value)) ? entry.block.catch(() => {}) : entry.block)); if (_tseI(own)) waits.push(own); if (waits.length === 0) return null; if (_tseI(value)) waits.push(value); const all = globalThis.Promise.all(waits); all.catch(() => {}); return all; };",
].join(" ");

function trackRuntime(waits: boolean): string {
  const start = waits ? "self.start ? _tseRun(self.start, block) : block()" : "block()";
  const add = waits ? "if (site > 0) _tseY(run, self.start, site); " : "";
  return [
    `let _tseTrack = ${BLOCK_MARK}.track, _tseKeep = (_self = Object()) => globalThis.Object.seal;`,
    "_tseKeep = Object((self = Object()) => function () { return (self.answer = arguments[0].v); });",
    `_tseTrack = Object((self = Object(), block = Object(), calls = Object(), ${waits ? "site" : "_site"} = 0) => { const run = ${start}; if (self.error) { run.catch(() => {}); throw self.error.v; } if (self.done) return self.answer; ${add}const pending = calls(); if (pending) { pending.add(run); void globalThis.Promise.resolve().then(() => { if (pending.has(run)) run.catch(() => {}); }); } return run; });`,
  ].join(" ");
}

const OPEN_ENTER = "_tseEnter(_tseH)(";

const OPEN_LEAVE = " _tseLeave(_tseH)(";

const CLOSE_LEAVE = "/*_tseL*/)";

const CLOSE_SUSPENDED = "/*_tse*/))";

const suspended = (value: string): string => `${OPEN_ENTER}await${OPEN_LEAVE}${value}))`;

const WAIT_FOR_ALL = "} finally { while ((_tseU().w = _tseX(-1)) !== null) await _tseU().w; }";

const awaiting = (value: string): string => `await ${value}`;

const settledWait = (wait: string, suspend = suspended): string =>
  `[${wait} = ${suspend(wait)}] = _tseIdle(${wait})`;

const settledValue = (value: string, suspend = suspended): string =>
  `[[${value}] = [${suspend(value)}]] = _tseWait(${value})`;

const waited = (args: string): string => `_tseQ().w = _tseX(${args}), ${settledWait("_tseQ().w")}`;

const AWAIT_SETTLED = settledValue("_tseQ().t");

const WAIT_PENDING = `${waited("_tseS")};`;

const DECLARE_FUNCTION = ` let ${AWAITED_VALUE} = Object(); const _tseC = new globalThis.Set(), _tseU = _tseCell(); const _tseS = _tseBegin(), _tseH = _tseOpen(_tseS), _tseQ = _tseCell();`;

const LEAVE_FUNCTION = `${OPEN_ENTER}0); ${WAIT_PENDING} _tseLeave(_tseH)(0);`;

/** @noRailsEquivalent PERMANENT */
export const FINALLY_MARK = "_tseFinally";

/** @noRailsEquivalent PERMANENT */
export const CATCH_MARK = "_tseCatch";

const CLOSE_TRACKED =
  "} catch (_tseE) { _tseJ.error = { v: _tseE }; throw _tseE; } finally { _tseJ.done = true; } }, ";

const ANSWER = ["_tseA = (", "/*_tseA*/)"] as const;

const SITES = [1, 2, 3, 4, 5, 6, 7, 8] as const;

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
  " const _tseC = new globalThis.Set(), _tseU = _tseCell();",
  `({ v: await ({ o: (${ENTER_CALL}), v: _tseU().t = `,
  `, w: (${SETTLE_CALL}) }).v, w: await _tseU().w }).v`,
  `(${ENTER_CALL}, _tseU().t = `,
  `, ${SETTLE_CALL}, ${settledWait("_tseU().w", awaiting)}, ${settledValue("_tseU().t", awaiting)}, _tseU().t)`,
  `const _tseJ = Object({}); return _tseTrack(_tseJ, async () => { let ${AWAITED_VALUE} = Object();`,
  `${CLOSE_TRACKED}() => _tseU().o > 0 && _tseC); `,
  "_tseKeep(_tseJ)({ v: (",
  "/*_tse*/) })",
  "; ",
  " const _tseS = _tseScope(), _tseH = 0, _tseQ = _tseCell();",
  `, w: (${SETTLE_CALL}, _tseU().w = _tseX(_tseS, _tseU().t, _tseU().w)) }).v, w: (${suspended("_tseU().w")}, ${waited("_tseS")}) }).v`,
  `, ${SETTLE_CALL}, ${waited("_tseS, _tseU().t, _tseU().w")}, ${settledValue("_tseU().t")}, ${waited("_tseS")}, _tseU().t)`,
  "globalThis.Object.seal({ v: _tseQ().t = ",
  `, w: (${waited("_tseS, _tseQ().t")}) }).v`,
  "_tseK({ k: _tseM(), v: ",
  `; ${WAIT_PENDING} `,
  ` ${OPEN_ENTER}0); ${waited("_tseS, null, null, true")}; `,
  `, ${waited("_tseS")}`,
  "try { ",
  ` } finally { ${WAIT_PENDING} }`,
  "(_tseQ().t = ",
  `, ${waited("_tseS, _tseQ().t")}, _tseQ().t)`,
  "_tseQ().t = (_tseQ(), ",
  `/*_tse*/), ${waited("_tseS, _tseQ().t")}, ${AWAIT_SETTLED}, ${waited("_tseS")}`,
  `/*_tse*/), ${waited("_tseS, _tseQ().t")}, ${AWAIT_SETTLED}, ${waited("_tseS")}, _tseQ().t)`,
  ` const _tseP = _tseStore.run(_tseM(), async () => { let ${AWAITED_VALUE} = Object(); _tseN++; try {`,
  `const _tseJ = Object({ start: _tseM() }); return _tseTrack(_tseJ, async () => { let ${AWAITED_VALUE} = Object();`,
  `${DECLARE_FUNCTION} try { `,
  ` } finally { ${LEAVE_FUNCTION} } `,
  `/*_tse*/), ${waited("_tseS, _tseQ().t")}`,
  ` ${OPEN_ENTER}0); `,
  `, _tseG = Object((${waited("_tseS")}))`,
  ` _tseEnter(_tseH)({ v: `,
  `, w: await _tseLeave(_tseH)(0) }).v`,
  `, ${OPEN_ENTER}0)`,
  `, ${suspended("0")}`,
  `, ${settledValue(AWAITED_VALUE)}`,
  "(_tseYield(_tseH).cause = ",
  `({ v: (_tseYield(_tseH).cause = `,
  `/*_tse*/)), w: ${suspended("0")} }).v`,
  ` _tseLeave(_tseH)(undefined`,
  ` ${OPEN_ENTER}await${OPEN_LEAVE}(/*_tseR*/`,
  "/*_tseR*/)))",
  `${DECLARE_FUNCTION} { void "${FINALLY_MARK}"; ${LEAVE_FUNCTION} } `,
  `, ${settledValue(TYPED_VALUE, awaiting)}`,
  "(_tseQ().t = (_tseQ(), ",
  `${TYPED_VALUE} = `,
  CLOSE_LEAVE,
  CLOSE_SUSPENDED,
  OPEN_ENTER,
  OPEN_LEAVE,
  ...SITES.map((site) => `, s: ${site} }).v`),
  ...SITES.map((site) => `${CLOSE_TRACKED}() => null, ${site}); `),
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
  CLOSE_ANSWER,
  SEPARATOR,
  DECLARE_MARK,
  CLOSE_AWAITED_PENDING,
  CLOSE_THENABLE_PENDING,
  OPEN_WAIT,
  CLOSE_WAIT,
  OPEN_SYNC_CALL,
  WAIT_STATEMENT,
  SETTLE_STATEMENT,
  WAIT_EXPRESSION,
  OPEN_RETURN,
  CLOSE_RETURN,
  OPEN_VALUE,
  CLOSE_VALUE,
  OPEN_STATEMENT_CALL,
  CLOSE_STATEMENT_CALL,
  CLOSE_OUTPUT,
  OPEN_SCOPED_BODY,
  OPEN_SCOPED_BLOCK,
  OPEN_SCOPED_FUNCTION,
  CLOSE_SCOPED_FUNCTION,
  CLOSE_OWN_CALL,
  ENTER_STATEMENT,
  WAIT_VAR,
  OPEN_TICK,
  CLOSE_TICK,
  ENTER_EXPRESSION,
  TICK_EXPRESSION,
  AWAIT_SCOPED_VALUE,
  OPEN_YIELD,
  OPEN_YIELD_TICK,
  CLOSE_YIELD_TICK,
  EMPTY_LEAVE,
  OPEN_AWAITED_RETURN,
  CLOSE_AWAITED_RETURN,
  OPEN_TYPED_FUNCTION,
  AWAIT_TYPED_VALUE,
  OPEN_OUTPUT,
  ASSIGN_TYPED_VALUE,
] = INSERTIONS.slice(8);
const CLOSE_SYNC_CALLS = INSERTIONS.slice(-2 * SITES.length, -SITES.length);
const CLOSE_SYNC_BLOCKS = INSERTIONS.slice(-SITES.length);
const WAIT_BEFORE_TEXT = `${WAIT_EXPRESSION.slice(2)}, `;
const CLOSE_BODY =
  "} catch (_tseE) { _tseF++; throw _tseE; } finally { _tseN--; } })(); _tseB.add(_tseP); return _tseP; ";
const CLOSE_SCOPED_BODY = CLOSE_BODY.replace("})();", "});");
const awaitBlocks = (answer: string, suspend = suspended): string =>
  `; _tseU().w = _tseAll(${answer}, _tseN + _tseF, _tseB), ${settledWait("_tseU().w", suspend)}, ${settledValue(answer, suspend)};`;
const SILENCE_BLOCKS = "void globalThis.Promise.allSettled(_tseB);";
const AWAIT_SCOPED_CALL = `${awaitBlocks("_tseR")} } catch (_tseE) { ${SILENCE_BLOCKS} throw _tseE; }`;
const OPEN_TYPED_CALL = `{ let _tseB: any, _tseN: any, _tseF: any; Object(() => { _tseB = new globalThis.Set(); _tseN = 0; _tseF = 0; })(); { void "${CATCH_MARK}"; ${SILENCE_BLOCKS} } _tseU().r = `;
const AWAIT_CALL = `; if (typeof _tseR?.then === "function") _tseR = await _tseR; else if (_tseN + _tseF > 0) await globalThis.Promise.all(_tseB); } catch (_tseE) { void globalThis.Promise.allSettled(_tseB); throw _tseE; }`;

/** @noRailsEquivalent PERMANENT */
export function awaitedValue(expr: string, awaits: Awaits, prior = "§="): string {
  if (awaits === false) return expr;
  const [open, close] = awaitedParens(awaits);
  return `${open}${awaits === "scoped" ? expr : awaitFlowReads(expr, prior)}${close}`;
}

function awaitedParens(awaits: Awaits): [open: string, close: string] {
  if (awaits === false) return ["", ""];
  if (awaits === true) return ["await (", ")"];
  if (awaits === "scoped") return [`${OPEN_VALUE}(`, `), ${AWAIT_SETTLED}, _tseQ().t)`];
  if (awaits === "settled") {
    return [`(${ASSIGN_TYPED_VALUE}(`, `)${AWAIT_TYPED_VALUE}, ${TYPED_VALUE})`];
  }
  return [`(${ASSIGN_VALUE}(`, `), ${IS_THENABLE} ? await ${AWAITED_VALUE} : ${AWAITED_VALUE})`];
}

export interface EmitStep {
  node: TseNode & { prior?: string };
  source?: TseNode;
  bufRef: string;
  awaits: Awaits;
  prefix?: string;
  suffix?: string;
  result?: string;
  raw?: boolean;
  before?: string;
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
  /(?:^|[^+])\+$|(?:^|[^-])-$|(?:^|[^\w$)\]])!$|[*/%&|^=<>~?:,.([{]$|(?<![\w$.])(?:typeof|instanceof|in|of|new|delete|void|throw|case|yield|await|extends|implements)$/;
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
  const text = uncommented(value, comments);
  const code = maskedCode(value, mask, comments);
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    if (!mask[i]) continue;
    const ch = value[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
    if (depth !== 0) continue;
    if (ch === ";" || (ch === "\n" && endsLine(code, text, i))) ends.push(i);
  }
  return ends;
}

function endsLine(code: string, text: string, i: number): boolean {
  const before = code.slice(0, i).trimEnd();
  const after = text.slice(i).trimStart();
  if (after === "" || after.startsWith(";") || before.endsWith(";")) return false;
  if (/(?<![\w$.])(?:yield|return|break|continue)$/.test(before)) return !/^[)\]},:?]/.test(after);
  const isTyped = before.endsWith(">") && typeArgumentsStart(before, before.length - 1) !== null;
  return (isTyped || !CONTINUES_AFTER_RE.test(before)) && !CONTINUES_BEFORE_RE.test(after);
}

function opensBody(value: string, prior: string): boolean {
  const isOpen = (): boolean => openFunctions(value, prior).at(-1)?.depth === 0;
  return FUNCTION_BLOCK_RE.test(value.trimEnd()) || (/\{\s*$/.test(value) && isOpen());
}

function awaitedStatements(
  value: string,
  awaits: Awaits,
  prior: string,
): [leading: string, last: string] {
  if (awaits === false) return ["", value];
  const comments: boolean[] = [];
  const mask = codeMask(value, comments, new Map(), prior);
  let leading = "";
  let start = 0;
  for (const end of statementEnds(value, mask, comments)) {
    leading += awaitedCall(value, mask, start, end, awaits) + value[end];
    start = end + 1;
  }
  return opensBody(value, prior)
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

function forEachClose(value: string, index: number, awaits: Awaits, declare: string): string {
  const queue = `_tseQ${index}`;
  const pending = `_tseN${index}`;
  const call = withoutComments(value).trim().replace(/\s*;$/, "").slice(1);
  const settle =
    declare === ""
      ? `${AWAIT_VALUE}; if (${pending} > 0) await ${queue}`
      : `, ${settledValue(AWAITED_VALUE, awaiting)}; _tseU().w = _tseAll(null, ${pending}, [${queue}]), ${settledWait("_tseU().w", awaiting)}`;
  return awaits === "thenable"
    ? `} catch (_tseE) { ${pending}++; throw _tseE; } finally { ${pending}--; } })().then(() => {}); }${call}${settle}; }`
    : `})().then(() => {}); }${call}; await ${queue}; }`;
}

function withoutComments(value: string): string {
  const comments: boolean[] = [];
  codeMask(value, comments);
  return uncommented(value, comments);
}

/** @noRailsEquivalent PERMANENT */
export function withoutTrailingComments(value: string): string {
  return value.slice(0, withoutComments(value).trimEnd().length);
}

const STATEMENT_AFTER_BRACE_RE =
  /^\s*(?!(?:else|catch|finally|while|in|instanceof|as|satisfies)(?![\w$]))[\w${]/;

function statementAfterClose(after: string, brace: boolean): number {
  const semicolon = /^\s*;/.exec(after);
  if (semicolon !== null) return semicolon[0].length;
  const isStatement = STATEMENT_AFTER_BRACE_RE.test(after);
  return isStatement && (brace || /^[^\S\n]*\n/.test(after)) ? 0 : -1;
}

const BLOCK_OPEN_RE = /(?:^|[;{}]|\)|=>|(?<![\w$.])(?:else|do|try|catch|finally|default\s*:))\s*$/;

const CASE_RE = /(?<![\w$.])case\b[^;{}]*:\s*$/;

function opensBlock(head: string, whole: string): boolean {
  if (BLOCK_OPEN_RE.test(head)) return true;
  if (!/:\s*$/.test(whole)) return false;
  const levels = [""];
  for (const ch of whole) {
    if (/[([{]/.test(ch)) levels.push(ch);
    else if (/[)\]}]/.test(ch) && levels.length > 1) {
      levels.pop();
      levels[levels.length - 1] += "()";
    } else levels[levels.length - 1] += ch;
  }
  return CASE_RE.test(levels.join(""));
}

const DECLARATION_RE =
  /(?:(?<![\w$.])(?:class|enum|interface|namespace)\s[^;{}()]*|\)\s*:\s*[\w$][^;{}()=?,]*|(?:^|[;{})]|(?<![\w$.])(?:else|do)\s|(?:[\w$\]"'`]|\+\+|--)\s*\n)\s*(?:[\w$]+\s*:\s*)+|[\w$)\]"'`]\s*\n)\s*$/;

function closedBrackets(value: string, mask?: boolean[]): Map<number, number> {
  const closed = new Map<number, number>();
  const open: number[] = [];
  for (let i = 0; i < value.length; i++) {
    if (mask?.[i] === false) continue;
    if (/[([{]/.test(value[i])) open.push(i);
    else if (/[)\]}]/.test(value[i]) && open.length > 0) closed.set(open.pop()!, i);
  }
  return closed;
}

interface OutputTag {
  prior: string;
  outer: number;
  depth: number;
  isLast: boolean;
  unclosed: number;
}

type Piece = TseNode & {
  prior: string;
  continues?: boolean;
  literal?: boolean;
  ends?: boolean;
  tag?: OutputTag;
  written?: Piece;
};

const LITERAL_RE = /^\}(?:\\[\s\S]|\$(?!\{)|[^`\\$])*(?:`|\$\{)/;

function* splitLiterals(
  nodes: TseNode[],
  priorCode: () => string,
): Generator<TseNode & { literal?: boolean }> {
  const open: [bracket: string, opens: "literal" | "statement" | null][] = [];
  for (const node of nodes) {
    if (node.kind === "text") {
      yield node;
      continue;
    }
    let rest: TseNode = node;
    let prior = node.kind === "code" ? priorCode() : `${priorCode()}§=`;
    let { mask, comments, code } = scanned(rest.value, prior);
    let text = uncommented(rest.value, comments);
    let outer = open.length;
    let i = 0;
    const resume = (at: number): void => {
      prior = priorCode();
      rest = slicedNode(rest, at);
      ({ mask, comments, code } = scanned(rest.value, prior));
      text = uncommented(rest.value, comments);
      outer = open.length;
      i = -1;
    };
    for (; i < text.length; i++) {
      const ch = text[i];
      if (!mask[i] || !/[{}()]/.test(ch)) continue;
      if (/[({]/.test(ch)) {
        const isLiteral = ch === "{" && text[i - 1] === "$" && !mask[i - 1];
        const isStatement = startsStatement(text.slice(0, i), ch, prior + code.slice(0, i));
        open.push([ch, isLiteral ? "literal" : isStatement ? "statement" : null]);
        continue;
      }
      while (ch === "}" && open.at(-1)?.[0] === "(") open.pop();
      const opens = open.pop()?.[1];
      const isOuter = open.length < outer;
      outer = Math.min(outer, open.length);
      if (opens === "literal") {
        const literal = LITERAL_RE.exec(rest.value.slice(i))?.[0] ?? "}";
        const end = i + literal.length;
        const continues = literal.endsWith("{") || rest.value.slice(end).trim() !== "";
        yield { ...slicedNode(rest, 0, i), kind: "code", continues: true };
        yield { ...slicedNode(rest, i, end), kind: "code", continues, literal: true };
        if (literal.endsWith("{")) open.push(["{", "literal"]);
        resume(end);
      } else if (opens === "statement" && isOuter && /^\s*\/(?![/*])/.test(text.slice(i + 1))) {
        yield { ...slicedNode(rest, 0, i + 1), kind: "code", continues: true };
        resume(i + 1);
      }
    }
    if (rest === node || rest.value.trim() !== "") yield rest;
  }
}

function splitBlocks(node: Piece): Piece[] {
  if (node.kind === "text" || node.literal) return [node];
  if (node.kind !== "code") return splitBlockExpr(node);
  const { value, prior } = node;
  const { mask, comments, closed, whole, groups } = scanned(value, prior);
  const text = uncommented(value, comments);
  const ends = new Set(statementEnds(value, mask, comments));
  let hasClosed = false;
  const cuts = [0];
  const cut = (at: number, rest = text): void => {
    if (text.slice(cuts[cuts.length - 1], at).trim() !== "" && rest.slice(at).trim() !== "") {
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
        (opensBlock(text.slice(0, i), whole.slice(0, prior.length + i)) &&
        !isValueNext(whole.slice(0, prior.length + i), groups)
          ? classStart(whole, groups, prior.length + i) === null
          : /^(?:async|generator)$/.test(opensFunction(whole, groups, prior.length + i) ?? ""));
      if (close !== undefined) {
        const isType = /=>\s*$/.test(text.slice(0, i)) && /^[^\S\n]*\{/.test(text.slice(close + 1));
        i = close;
        if (isType) continue;
        if (isBlock && STATEMENT_AFTER_BRACE_RE.test(text.slice(close + 1))) cut(close + 1);
      } else if (isBlock) cut(i + 1, value);
    } else if (/[)\]}]/.test(ch)) {
      hasClosed = true;
      if (ch === "}") cut(i);
      const length = statementAfterClose(text.slice(i + 1), ch === "}");
      if (length > 0 || (length === 0 && !closesHeader(whole, groups, prior.length + i)))
        cut(i + 1 + length);
    } else if (ch === "\n" && hasClosed && ends.has(i)) {
      const before = value.slice(0, i);
      if (separatorAfter(before, prior) !== "") cut(i);
      hasClosed = false;
    }
  }
  return cuts.map((start, i) => ({
    ...slicedNode(node, start, cuts[i + 1]),
    continues: cuts[i + 1] === undefined ? node.continues : /[}\n]/.test(value[cuts[i + 1]]),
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

function splitBlockExpr(node: Exclude<Piece, { kind: "text" }>): Piece[] {
  const { value } = node;
  const open = openBraces(value, node.prior).find((at) =>
    FUNCTION_BLOCK_RE.test(value.slice(0, at + 1)),
  );
  if (open === undefined) return [node];
  const after = value.slice(open + 1);
  if (node.kind === "blockExpr" && after.trim() === "") return [node];
  const raw = node.kind === "rawExpr" || (node.kind === "blockExpr" && node.raw);
  const opener: Piece = { ...slicedNode(node, 0, open + 1), kind: "blockExpr", raw };
  if (withoutComments(after).trim() === "") return [opener];
  const prior = condensed(node.prior + scanned(value, node.prior).code.slice(0, open + 1));
  return [opener, ...splitBlocks({ ...slicedNode(node, open + 1), kind: "code", prior })];
}

function isInsideExpression(code: string, opened: Map<number, number>): boolean {
  const at = enclosing(code, opened);
  return at >= 0 && (code[at] !== "{" || code[at - 1] === "§" || isObject(code, opened, at));
}

const TYPED_RE = /(?<![\w$.])(?:(?:let|var)\s[^;=]*:|as|satisfies)\s*$/;

function endsExpression(code: string, opened: Map<number, number>): boolean {
  const brace = opened.get(code.trimEnd().length - 1);
  if (brace === undefined || code[brace] !== "{") return false;
  const head = code.slice(0, brace);
  if (/=>\s*$/.test(head) || TYPED_RE.test(head) || isObject(code, opened, brace)) return true;
  const start = functionStart(code, opened, brace);
  return start !== null && isOperandNext(code.slice(0, start), opened);
}

function pieces(nodes: TseNode[]): Piece[] {
  const placed: Piece[] = [];
  const tags: OutputTag[] = [];
  let prior = "";
  for (const node of splitLiterals(nodes, () => prior)) {
    const isOutput = node.kind !== "text" && node.kind !== "code";
    const split = splitBlocks({ ...node, prior: isOutput ? `${prior}§=` : prior });
    for (const [i, piece] of split.entries()) {
      if (piece.kind !== "code" && piece.kind !== "blockExpr") {
        const isText = piece.kind === "text";
        const code = isText ? piece.value : withoutTrailingComments(piece.value);
        const value = isText
          ? piece.value
          : code.replace(/\s*;$/, "") + piece.value.slice(code.length);
        placed.push({ ...piece, value });
        prior = condensed(`${prior}§;`);
        continue;
      }
      const { value } = piece;
      const start = piece.kind === "blockExpr" ? `${prior}§=` : prior;
      const { code } = scanned(value, start);
      const whole = start + (piece.literal ? (value.endsWith("{") ? "}§{" : "}§") : code);
      const groups = openings(whole);
      const open = unclosed(whole);
      if (piece.kind === "blockExpr") {
        const tag = { prior, outer: unclosed(prior).length, depth: open.length, isLast: true };
        tags.push({ ...tag, unclosed: 0 });
        placed.push({ ...piece, prior: start, tag: tags.at(-1) });
        prior = condensed(whole);
        continue;
      }
      const tag = tags.at(-1);
      const rest = tag === undefined ? "" : open.slice(tag.outer);
      const isClose = BLOCK_CLOSE_RE.test(value);
      const isEnd =
        tag !== undefined &&
        !(piece.literal && piece.continues) &&
        (rest === "" || (isClose && /^\(+$/.test(rest) && !split[i + 1]?.value.startsWith("}")));
      if (tag !== undefined && unclosed(start).length === tag.depth && /^\s*\}/.test(code)) {
        tag.isLast &&= isEnd && isClose;
      }
      if (isEnd) {
        tags.pop();
        tag.unclosed = rest.length;
        placed.push({ ...piece, prior: start, tag });
        prior = condensed(`${tag.prior}§;`);
        continue;
      }
      const isInside = isInsideExpression(whole, groups);
      const continues = piece.continues || (!piece.literal && isInside);
      const ends = !continues && endsExpression(whole, groups);
      placed.push({ ...piece, prior: start, continues, ends });
      const isTagEnd = i === split.length - 1 && !continues && !/[{}]\s*$/.test(whole);
      prior = condensed(whole + (isTagEnd || ends ? ";" : ""));
    }
  }
  return placed;
}

function unclosed(code: string): string {
  let open = "";
  for (const ch of code) {
    if (/[([{]/.test(ch)) open += ch;
    else if (/[)\]}]/.test(ch)) open = open.slice(0, -1);
  }
  return open;
}

function takesBlock(value: string, prior: string): boolean {
  if (!ARROW_BLOCK_RE.test(value)) return false;
  const start = arrowStart(value);
  const mask = codeMask(value, [], new Map(), prior);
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

function openBraces(value: string, prior: string): number[] {
  const mask = codeMask(value, [], new Map(), prior);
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
  return code[brace] === "{" && isValueNext(code.slice(0, brace), opened);
}

function isValueNext(head: string, opened: Map<number, number>): boolean {
  if (isOperandNext(head, opened)) return true;
  return /[\w$§\]]\s*:\s*$/.test(head) && isObject(head, opened, enclosing(head, opened));
}

const CONTROL_RE = /(?<![\w$.])(?:if|for|for\s+await|while|switch|catch|with)\s*$/;

const CALLED_RE = /[\w$](?<!(?<![\w$.])(?:new|import|keyof|typeof|extends|infer|is))\s*$/;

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
    if (/^(?:[*/%^]|\+(?!readonly|\?))/.test(text.slice(i, i + 9))) return null;
    if (/[)\]}]/.test(text[i])) nested++;
    if (/[([{]/.test(text[i]) && nested-- === 0) return null;
    if (nested === 0 && text[i] === "(" && CALLED_RE.test(text.slice(0, i))) return null;
    if (nested === 0 && stop.test(text.slice(i, i + 2))) return null;
    if (text[i] === ">" && text[i - 1] !== "=") depth++;
    if (text[i] !== "<" || --depth > 0) continue;
    return nested === 0 && word.test(text.slice(0, i)) ? i : null;
  }
  return null;
}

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
  return (
    /(?:[^>{]|§\{)$/.test(head) &&
    (CONTINUES_AFTER_RE.test(head) || /(?<![\w$.])(?:return|const|let|var)$/.test(head))
  );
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

function isWholeType(type: string): boolean {
  const names = type.replace(/=>/g, "");
  if (names.split("<").length > names.split(">").length) return false;
  return !/(?:^|[<|&,:]|=>|(?<![\w$.])(?:is|keyof|typeof|readonly|extends|infer|unique))\s*$/.test(
    type,
  );
}

function isOneType(type: string, braces: number[]): boolean {
  const isWhole = (at: number): boolean =>
    isWholeType(type.slice(0, at).replace(/(?<=[^)\s]\s*)=>\s*$/, ""));
  return isWholeType(type) && !braces.some(isWhole);
}

function functionHead(code: string, opened: Map<number, number>, brace: number): string | null {
  const head = code.slice(0, brace).trimEnd();
  let close = head.length - 1;
  if (head[close] !== ")") {
    const braces: number[] = [];
    for (; close >= 0 && !/^(?:[;?]|=(?!>))/.test(head.slice(close, close + 2)); close--) {
      const group = opened.get(close);
      if (group !== undefined) {
        if (head[group] === "{") braces.push(group);
        close = group;
      } else if (/[([{]/.test(head[close])) return null;
      if (head[close] === ":" && /\)\s*$/.test(head.slice(0, close))) break;
    }
    const from = close + 1;
    const inner = braces.map((brace) => brace - from);
    if (head[close] !== ":" || !isOneType(head.slice(from), inner)) return null;
    close = head.slice(0, close).trimEnd().length - 1;
  }
  let name = head.slice(0, opened.get(close) ?? 0).trimEnd();
  if (name.endsWith(">"))
    name = name
      .slice(0, typeArgumentsStart(name, name.length - 1, ...DECLARED_TYPES) ?? 0)
      .trimEnd();
  return name;
}

const GENERATOR_RE = /\*\s*(?:#?[\w$]+|§+|\[[^\]]*\])?$/;

/** @noRailsEquivalent PERMANENT */
export function isInGenerator(prior = ""): boolean {
  if (!prior.includes("*")) return false;
  const groups = openings(prior);
  let at = enclosing(prior, groups);
  while (at >= 0 && (prior[at] !== "{" || opensFunction(prior, groups, at) === null)) {
    at = enclosing(prior.slice(0, at), groups);
  }
  if (at < 0 || /=>\s*$/.test(prior.slice(0, at))) return false;
  return GENERATOR_RE.test(functionHead(prior, groups, at) ?? "");
}

const FUNCTION_RE = /(?<![\w$.])(?:async\s+)?function\s*\*?\s*[\w$]*$/;

function functionStart(code: string, opened: Map<number, number>, brace: number): number | null {
  const start = FUNCTION_RE.exec(functionHead(code, opened, brace) ?? "")?.index;
  return start ?? classStart(code, opened, brace);
}

function parametersStart(head: string, opened: Map<number, number>): number {
  const parameters = head.slice(0, -2).trimEnd();
  const typed = /\)\s*:[^;()]*$/.exec(parameters)?.index;
  const start = opened.get(typed ?? parameters.length - 1) ?? parameters.search(/[\w$]+$/);
  const name = parameters.slice(0, start).trimEnd();
  if (!name.endsWith(">")) return start;
  return typeArgumentsStart(name, name.length - 1, /async\s*$/) ?? start;
}

function asyncKind(head: string): "async" | "generator" {
  return /^async\s*(?:function\s*)?\*/.test(head) ? "generator" : "async";
}

function opensFunction(
  code: string,
  opened: Map<number, number>,
  brace: number,
): "sync" | "async" | "generator" | null {
  const head = code.slice(0, brace).trimEnd();
  if (/[§$]$/.test(code.slice(0, brace))) return null;
  if (head.endsWith("=>")) {
    const start = parametersStart(head, opened);
    return /(?<![\w$.])async\s*$/.test(head.slice(0, start)) ? "async" : "sync";
  }
  const start = functionStart(code, opened, brace);
  if (start !== null) {
    const isAsync = /^async(?![\w$])/.test(code.slice(start));
    return isAsync ? asyncKind(code.slice(start, brace)) : "sync";
  }
  const name = functionHead(code, opened, brace);
  if (name === null || !/[\w$\]§]$/.test(name)) return null;
  const outer = enclosing(name, opened);
  const isMember = isObject(code, opened, outer) || classStart(code, opened, outer) !== null;
  const isStatement = CONTROL_RE.test(name) || /(?<![\w$.])case\s[^;:{}]*$/.test(name);
  if (!isMember && (isStatement || code.slice(head.length, brace).includes("\n"))) return null;
  const method = /(?<![\w$.])async\s*\*?\s*(?:#?[\w$]+|§+|\[[^\]]*\])$/.exec(name);
  return method === null ? "sync" : asyncKind(method[0]);
}

function opensDeclared(code: string, opened: Map<number, number>, brace: number): boolean {
  return !/=>\s*$/.test(code.slice(0, brace)) && opensFunction(code, opened, brace) !== null;
}

interface OpenFunction {
  depth: number;
  awaits: boolean;
  yields?: boolean;
  isScoped?: boolean;
}

function openFunctions(value: string, prior: string): OpenFunction[] {
  const open = openBraces(value, prior);
  const { whole, groups } = scanned(value, prior);
  return open.flatMap((index, i) => {
    const kind = opensFunction(whole, groups, prior.length + index);
    if (kind === null) return [];
    return [{ depth: open.length - 1 - i, awaits: kind !== "sync", yields: kind === "generator" }];
  });
}

function scanned(value: string, prior = "") {
  const comments: boolean[] = [];
  const literals = new Map<number, number>();
  const substitutions = new Map<number, number>();
  const mask = codeMask(value, comments, literals, prior, substitutions);
  const closed = closedBrackets(value, mask);
  for (const [close, open] of literals) closed.set(open, close);
  const opened = new Map([...closed].map(([open, close]) => [close, open]));
  const code = maskedCode(value, mask, comments);
  const whole = prior + code;
  const groups = prior === "" ? opened : openings(whole);
  return { mask, comments, closed, opened, code, whole, groups, substitutions };
}

function openings(code: string): Map<number, number> {
  return new Map([...closedBrackets(code)].map(([open, close]) => [close, open]));
}

function condensed(code: string): string {
  const levels = [""];
  for (const ch of code) {
    const level = levels.length - 1;
    if (/[([{]/.test(ch)) levels.push(ch);
    else if (/[)\]}]/.test(ch) && level > 0) levels[level - 1] += levels.pop()![0] + ch;
    else if (ch === ";") levels[level] = `${level > 0 ? levels[level][0] : ""};`;
    else levels[level] += ch;
  }
  return levels.join("");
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
  /(?<![\w$.])(?:(?:let|var)\s(?:[^\n;]*,)?(?:[^\n;=()]*|\s*[\w$]+\s*!?:(?:=>|\(\)|[^\n;=()])*)|const\s[^\n;=()]*:[^\n;=()]*|(?:as|satisfies)\s+(?:\(\))?[^\n;()]*|type\s[^\n;]*|(?:break|continue)[^\n;]*)$/;

const NEW_RE = /(?<![\w$]|(?<!\.\.)\.)new\s*$/;

interface Callee {
  start: number;
  optional: boolean;
}

function callee(
  text: string,
  opened: Map<number, number>,
  paren: number,
  whole: string,
  groups: Map<number, number>,
): Callee | null {
  const offset = whole.length - text.length;
  let head = text.slice(0, paren).trimEnd();
  let optional = false;
  if (head.endsWith("}")) {
    const start = functionStart(text, opened, opened.get(head.length - 1) ?? 0);
    const isValue = start !== null && isValueNext(whole.slice(0, offset + start), groups);
    if (!isValue) return null;
    return { start: NEW_RE.exec(text.slice(0, start))?.index ?? start, optional };
  }
  if (text.slice(head.length, paren).includes("\n") && ENDS_AT_LINE_RE.test(condensed(head))) {
    return null;
  }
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
        isBroken && ENDS_AT_LINE_RE.test(condensed(text.slice(0, brace ?? before.length)));
      const start = brace === undefined ? null : functionStart(text, opened, brace);
      if (start !== null && isValueNext(whole.slice(0, offset + start), groups)) {
        head = text.slice(0, start);
        break;
      }
      const indexes = isIndex && brace !== undefined && !isEnded && isObject(text, opened, brace);
      if (/\}!?$/.test(before) && !isBroken && !indexes) return null;
      head = text.slice(0, group);
      if (isCall && CONTROL_RE.test(before)) return null;
      const isHeader = closesHeader(whole, groups, offset + before.length - 1);
      if ((follows || indexes) && !isHeader && !NOT_CALLEE_RE.test(before)) {
        if (isEnded) break;
        if (isBroken && types) return null;
        head = before;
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
  return { start: NEW_RE.exec(head)?.index ?? head.length, optional };
}

interface BlockCalls {
  callees: Map<number, Callee>;
  readers: Set<number>;
  waited: Map<number, Callee>;
  awaited: boolean;
  sync: boolean;
  isStatement: boolean;
}

function isConcise(level: string): boolean {
  for (let types = ""; types !== level;) {
    types = level;
    level = level.replace(/(?<=[\w$])<(?:=>|[^<>])*>/g, "");
  }
  return /=>/.test(level.slice(level.search(/[^,;]*$/)));
}

function isInsideArrow(code: string): boolean {
  const prior = condensed(code);
  const opened = openings(prior);
  const levels: string[] = [];
  let end = prior.length;
  let at = enclosing(prior, opened);
  for (; at >= 0; at = enclosing(prior.slice(0, at), opened)) {
    if (prior[at] === "{" && prior[at - 1] !== "§" && !isObject(prior, opened, at)) break;
    levels.push(prior.slice(at + 1, end));
    end = at;
  }
  const statement = prior.slice(at + 1, end);
  const start = statementEnds(statement, Array(statement.length).fill(true), []).at(-1) ?? -1;
  return [...levels, statement.slice(start + 1)].some(isConcise);
}

function blockCalls(value: string, prior: string): BlockCalls {
  const { mask, closed, opened, code, whole, groups } = scanned(value, prior);
  const calls: BlockCalls = {
    callees: new Map(),
    readers: new Set(),
    waited: new Map(),
    awaited: false,
    sync: false,
    isStatement: false,
  };
  const enterFunction = (): void => {
    if (!calls.sync) calls.waited = new Map(calls.callees);
    calls.callees.clear();
    calls.readers.clear();
    Object.assign(calls, { awaited: false, sync: true, isStatement: false });
  };
  let level = "";
  for (let i = 0; i < value.length - 1; i++) {
    const close = closed.get(i);
    if (close !== undefined) {
      level += "()";
      i = close;
    } else if (mask[i] && /[([{]/.test(value[i])) {
      if (
        isConcise(level) ||
        isInsideArrow(whole.slice(0, prior.length + i)) ||
        (value[i] === "{" && opensFunction(whole, groups, prior.length + i) !== null)
      ) {
        enterFunction();
      }
      const called = value[i] === "(" ? callee(code, opened, i, whole, groups) : null;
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
  if (isConcise(level) || /(?<![\w$])function\s*\*/.test(level)) enterFunction();
  return calls;
}

function dropReaders(calls: BlockCalls): void {
  for (const reader of calls.readers) {
    if (!calls.sync) calls.waited.set(reader, calls.callees.get(reader)!);
    calls.callees.delete(reader);
  }
}

const DECLARED_BODY_RE =
  /^(?:(?:async\s+)?function|(?:abstract\s+)?class|interface|(?:const\s+)?enum|namespace)(?![\w$])/;

const NOT_WAITED_RE =
  /^(?:type\s+[\w$]+\s*[=<]|(?:declare|throw|debugger|import|export)(?![\w$(.]))/;

function waitedStatements(value: string, prior: string, awaitsCalls = true): string {
  const { mask, comments, closed, opened, code, whole, groups } = scanned(value, prior);
  const offset = prior.length;
  const inserts = new Map<number, string>();
  const insert = (at: number, text: string): void => {
    inserts.set(at, (inserts.get(at) ?? "") + text);
  };
  const find = (at: number, end: number, test: (i: number) => boolean): number | null => {
    for (let i = at; i < end; i++) {
      if (!mask[i]) continue;
      if (test(i)) return i;
      i = closed.get(i) ?? i;
    }
    return null;
  };
  const visit = (start: number, end: number): void => {
    const slices = [mask.slice(start, end), comments.slice(start, end)] as const;
    let from = start;
    for (const at of statementEnds(value.slice(start, end), ...slices)) {
      statement(from, start + at);
      const next = uncommented(value, comments)
        .slice(start + at)
        .trimStart();
      if (value[start + at] === "\n" && CONTINUES_BEFORE_RE.test(next))
        insert(start + at, SEPARATOR);
      from = start + at + 1;
    }
    statement(from, end);
  };
  const isInHeader = (at: number): boolean =>
    whole[enclosing(whole.slice(0, offset + at), groups)] === "(";
  const statement = (start: number, end: number): void => {
    if (isInHeader(start)) return;
    let at = start;
    let isCatch = false;
    let isFinally = false;
    let isTry = false;
    for (;;) {
      while (at < end && /\s/.test(code[at])) at++;
      if (at >= end) return;
      const rest = code.slice(at, end);
      if (value[at] === "{" && mask[at]) {
        const close = closed.get(at);
        if (isCatch) insert(at + 1, SETTLE_STATEMENT);
        if (isFinally) insert(at + 1, ENTER_STATEMENT);
        isCatch = false;
        isFinally = false;
        visit(at + 1, Math.min(close ?? end, end));
        if (close === undefined) return;
        if (isTry) insert(close, WAIT_STATEMENT);
        isTry = false;
        at = close + 1;
        continue;
      }
      if (value[at] === "}" && mask[at]) {
        const brace = groups.get(offset + at);
        if (brace !== undefined && isObject(whole, groups, brace)) return resumed(start, end);
        at++;
        continue;
      }
      const word = /^(?:(?:else|do|try|finally|catch)(?![\w$])|(?!case(?![\w$]))[\w$]+\s*:)/.exec(
        rest,
      );
      if (word !== null) {
        isCatch = word[0] === "catch";
        isFinally = word[0] === "finally";
        isTry = word[0] === "try";
        at += word[0].length;
        if (!isCatch || !/^\s*\(/.test(code.slice(at, end))) continue;
        at = (closed.get(code.indexOf("(", at)) ?? end) + 1;
        continue;
      }
      const header = /^(?:if|for(?:\s+await)?|while|switch|with)\s*(?=\()/.exec(rest);
      if (header !== null) {
        at = (closed.get(at + header[0].length) ?? end) + 1;
        continue;
      }
      if (/^case(?![\w$])/.test(rest)) {
        let conditions = 0;
        const colon = find(at, end, (i) => {
          if (value[i] === "?" && !/[.?]/.test(value[i + 1]) && value[i - 1] !== "?") conditions++;
          return value[i] === ":" && conditions-- === 0;
        });
        if (colon === null) return;
        at = colon + 1;
        continue;
      }
      if (DECLARED_BODY_RE.test(rest)) {
        const isFunction = /^(?:async|function|abstract|class)/.test(rest);
        const isBody = (i: number): boolean =>
          value[i] === "{" && (!isFunction || opensDeclared(whole, groups, offset + i));
        const close = closed.get(find(at, end, isBody) ?? -1);
        if (close === undefined) return;
        at = close + 1;
        continue;
      }
      break;
    }
    const rest = code.slice(at, end).trimEnd();
    const last = at + rest.length;
    if (/^[)\],.;?]/.test(rest)) return resumed(start, end);
    if (NOT_WAITED_RE.test(rest)) return;
    if (find(at, last, (i) => /[([{]/.test(value[i]) && !closed.has(i)) !== null) return;
    if (find(at, last, (i) => /[)\]}]/.test(value[i])) !== null) return;
    if (/^(?:const|let|(?:await\s+)?using)(?![\w$])/.test(rest))
      return insert(last, WAIT_STATEMENT);
    if (/^(?:return|break|continue|var)(?![\w$])/.test(rest)) {
      insert(at, OPEN_RETURN);
      return insert(value[end] === ";" ? end + 1 : last, CLOSE_RETURN);
    }
    const paren = opened.get(last - 1);
    const operand = at + (/^await\s+/.exec(rest)?.[0].length ?? 0);
    const isCall =
      code[last - 1] === ")" &&
      paren !== undefined &&
      callee(code, opened, paren, whole, groups)?.start === operand;
    if (!isCall) return insert(last, WAIT_EXPRESSION);
    insert(operand, operand === at ? OPEN_STATEMENT_CALL : OPEN_VALUE);
    const close = awaitsCalls ? CLOSE_STATEMENT_CALL : CLOSE_OWN_CALL;
    insert(last, operand === at ? close : `${CLOSE_VALUE}${WAIT_EXPRESSION}`);
  };
  const resumed = (start: number, end: number): void => {
    const until = whole.slice(0, offset + end).trimEnd();
    const outer = enclosing(until, groups);
    if (whole[outer] === "(") return;
    if (isInsideExpression(until, groups) || classStart(whole, groups, outer) !== null) return;
    let first: number | undefined;
    let isLiteral = false;
    for (let i = start; i < end; i++) {
      if (!mask[i]) continue;
      i = closed.get(i) ?? i;
      if (!/[)\]}]/.test(value[i]) || opened.has(i)) continue;
      const open = groups.get(offset + i);
      if (open === undefined || closesHeader(whole, groups, offset + i)) return;
      first = open;
      isLiteral ||=
        value[i] === "]"
          ? isValueNext(whole.slice(0, open), groups)
          : isObject(whole, groups, open);
    }
    if (first === undefined || !isLiteral) return;
    const head = condensed(whole.slice(outer + 1, first));
    const word = /^.*(?<![\w$.])(const|let|using|var|return|throw|export)(?![\w$])/s.exec(
      head.slice(head.lastIndexOf(";") + 1),
    )?.[1];
    if (word === "return" || word === "throw" || word === "export") return;
    const last = until.length - offset;
    insert(last, word === undefined ? WAIT_EXPRESSION : word === "var" ? WAIT_VAR : WAIT_STATEMENT);
  };
  const [first] = statementEnds(value, mask, comments);
  const isTail = isInsideExpression(prior, openings(prior));
  if (!isTail) visit(0, value.length);
  else {
    resumed(0, first ?? value.length);
    if (first !== undefined) visit(first + 1, value.length);
  }
  for (let at = 0; at < value.length; at++) {
    const close = find(at, value.length, (i) => value[i] === "}");
    if (close === null) break;
    const brace = groups.get(offset + close);
    if (brace !== undefined && /(?<![\w$.])try\s*$/.test(whole.slice(0, brace))) {
      insert(close, WAIT_STATEMENT);
    }
    at = close;
  }
  return [...value.split(""), ""].map((ch, i) => (inserts.get(i) ?? "") + ch).join("");
}

const PARAMETERS_END_RE =
  /^(?:\s*=>|[^\S\n]*\{|\s*:\s*(?!(?:new|class|function|async|await)(?![\w$]))[\w$[][^?;(){}=]*(?:=>|\{))/;

function openParameters(value: string, nodes: Piece[], index: number): number | null {
  const mask = codeMask(value, [], new Map(), nodes[index].prior);
  const closed = closedBrackets(value, mask);
  const open: (number | null)[] = [];
  for (let i = 0; i < value.length; i++) {
    if (mask[i] && /[([{]/.test(value[i]) && !closed.has(i)) {
      open.push(value[i] === "(" && !CONTROL_RE.test(value.slice(0, i)) ? i : null);
    }
  }
  for (let at = index + 1; at < nodes.length; at++) {
    const node = nodes[at];
    if (node.kind === "text") continue;
    const { mask: nodeMask, code } = scanned(node.value, node.prior);
    for (let i = 0; i < node.value.length; i++) {
      if (!nodeMask[i]) continue;
      if (/[([{]/.test(node.value[i])) open.push(null);
      else if (/[)\]}]/.test(node.value[i])) {
        const paren = open.pop() ?? null;
        if (paren !== null && PARAMETERS_END_RE.test(code.slice(i + 1))) return paren;
        if (open.length === 0) return null;
      }
    }
  }
  return null;
}

function isTextOnly(nodes: Piece[], index: number): boolean {
  const next = nodes.slice(index + 1).find(({ kind }) => kind !== "text");
  return next?.kind === "code" && BLOCK_CLOSE_RE.test(next.value);
}

function enterParameters(calls: BlockCalls, paren: number | null): void {
  if (paren === null) return;
  calls.sync = true;
  for (const at of calls.callees.keys()) if (at <= paren) calls.callees.delete(at);
}

function closesHeader(code: string, opened: Map<number, number>, close: number): boolean {
  return CONTROL_RE.test(code.slice(0, opened.get(close) ?? 0));
}

function separatorAfter(leading: string, prior: string): string {
  const { whole, groups } = scanned(leading, prior);
  const text = whole.trimEnd();
  return closesHeader(text, groups, text.length - 1) || /(?<![\w$.])(?:else|do)$/.test(text)
    ? ""
    : SEPARATOR;
}

function statementEnd(value: string, start: number, prior: string): number | null {
  const { mask, comments } = scanned(value, prior);
  const rest = value.slice(start);
  const [found] = statementEnds(rest, mask.slice(start), comments.slice(start));
  let end = start + (found ?? rest.length);
  let depth = 0;
  for (let at = start; at < end; at++) {
    if (mask[at] && /[([{]/.test(value[at])) depth++;
    else if (mask[at] && /[)\]}]/.test(value[at]) && --depth < 0) end = at;
  }
  return depth > 0 ? null : uncommented(value, comments).slice(0, end).trimEnd().length;
}

function assignedAnswers(value: string, prior: string): [value: string, isOpen: boolean] {
  const { mask, closed, code, whole, groups } = scanned(value, prior);
  const chars = [...value.split(""), ""];
  let isOpen = false;
  for (let i = 0; i < value.length; i++) {
    if (!mask[i]) continue;
    if (value[i] === "{" && opensFunction(whole, groups, prior.length + i) !== null) {
      i = closed.get(i) ?? i;
    }
    const answer = /^return(?![\w$])[^\S\n]*(?=[^\s;}:])/.exec(code.slice(i));
    if (answer === null || /[\w$.]/.test(value[i - 1] ?? "")) continue;
    const start = i + answer[0].length;
    const end = statementEnd(value, start, prior);
    chars[start] = `${answer[0] === "return" ? " " : ""}${ANSWER[0]}${chars[start]}`;
    if (end === null) isOpen = true;
    else chars[end] = `${ANSWER[1]}${chars[end]}`;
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

function isWaitedValue(node: Piece): boolean {
  if (node.kind !== "expr" && node.kind !== "rawExpr") return false;
  return /[^\w$\s]/.test(node.value) && layoutSection(node.value, node.prior) === null;
}

interface Bracket {
  before: string;
  after: string;
  optional: boolean;
  takesBlock: boolean;
  block: "awaited" | "tracked" | "sync" | null;
  site?: number;
}

export function* emitSteps(
  nodes: TseNode[],
  bufvar: string,
  async: boolean | undefined,
  typed = false,
): Generator<EmitStep> {
  const split = pieces(nodes);
  const steps = [...stepsOf(split, bufvar, async, "", false)];
  const uses = (...opens: string[]): boolean =>
    steps.some(({ node }) => opens.some((open) => node.value.includes(open)));
  const waits = uses(OPEN_SYNC_CALL);
  const hasFunction = steps.some(({ node }) => node.value.endsWith(` ${DECLARE_VALUE}`));
  const calls = uses(OPEN_AWAITED_CALL, OPEN_THENABLE_CALL);
  if (!waits && !calls && !(typed && hasFunction)) return yield* steps;
  const declare = waits ? `${DECLARE_CALLS}${DECLARE_MARK}` : DECLARE_CALLS;
  const track = uses(OPEN_BLOCK) ? `${trackRuntime(waits)} ` : "";
  const value = waits
    ? `${CALL_RUNTIME} ${PENDING_RUNTIME} ${track}${declare.trimStart()} try {`
    : `${CALL_RUNTIME} ${track}${declare.trimStart()}`;
  yield { node: { kind: "code", value, srcLine: 0 }, bufRef: "_ob", awaits: false };
  const scoped = waits ? markedReturns(split).map(scopedPiece) : split;
  const returns = new Set<string>();
  const suspend = suspensions();
  for (const step of stepsOf(scoped, bufvar, async, declare, waits)) {
    const source = (step.source as Piece | undefined)?.written ?? step.source;
    const node = { ...step.node, value: answered(step.node.value, returns) };
    const emitted = waits ? suspend({ ...step, node, source }) : { ...step, node, source };
    yield typed ? typedStep(emitted, waits) : emitted;
  }
  if (!waits) return;
  const last = { kind: "code", value: `\n${WAIT_FOR_ALL}`, srcLine: steps.at(-1)!.node.srcLine };
  yield { node: last as TseNode, bufRef: "_ob", awaits: false };
}

function typedStep(step: EmitStep, waits: boolean): EmitStep {
  const { node, prefix, suffix, result, awaits } = step;
  if (node.kind === "text") return step;
  let value = node.value
    .replaceAll(OPEN_SCOPED_FUNCTION, OPEN_TYPED_FUNCTION)
    .replaceAll(CLOSE_SCOPED_FUNCTION, "")
    .replaceAll(AWAIT_VALUE, AWAIT_TYPED_VALUE)
    .replace(ASSIGNED_VALUE_RE, TYPED_VALUE);
  if (value.startsWith(OPEN_OUTPUT)) {
    value = `${OPEN_OUTPUT}${value.slice(OPEN_OUTPUT.length).trimStart()}`;
  }
  return {
    ...step,
    node: { ...node, value },
    prefix: prefix?.replace(OPEN_CALL, OPEN_TYPED_CALL),
    suffix: suffix?.replace(
      waits ? AWAIT_SCOPED_CALL : AWAIT_CALL,
      awaitBlocks("_tseU().r", waits ? suspended : awaiting),
    ),
    result: result && "_tseU().r",
    awaits: awaits === "thenable" && node.kind !== "code" ? "settled" : awaits,
  };
}

const ASSIGNED_VALUE_RE = /(?<!\blet )\b_tseV\b/g;

function answered(value: string, returns: Set<string>): string {
  return value
    .replaceAll(ANSWER[0], OPEN_ANSWER)
    .replaceAll(ANSWER[1], CLOSE_ANSWER)
    .replace(RETURN_MARK_RE, (_, end: string | undefined, id: string) => {
      if (end === undefined) returns.add(id);
      return end === undefined ? OPEN_RETURN : returns.has(id) ? CLOSE_RETURN : "";
    });
}

const RETURN_MARK_RE = /\/\*_tse(End)?Return(\d+)\*\//g;

function markedReturns(nodes: Piece[]): Piece[] {
  const marks = nodes.map(() => new Map<number, string>());
  const open: { index: number; at: number; depth: number }[] = [];
  let id = 0;
  for (const [index, { kind, literal, value, prior }] of nodes.entries()) {
    if (kind !== "code" || literal) continue;
    const { mask, comments, code, whole, groups } = scanned(value, prior);
    let depth = unclosed(prior).length;
    for (let i = 0; i < value.length; i++) {
      if (!mask[i]) continue;
      if (/[([{]/.test(value[i])) depth++;
      else if (/[)\]}]/.test(value[i])) {
        depth--;
        while (depth < (open.at(-1)?.depth ?? 0)) open.pop();
        const end = depth === open.at(-1)?.depth ? statementEnd(value, i + 1, prior) : null;
        if (end === null) continue;
        const from = open.pop()!;
        marks[from.index].set(from.at, `/*_tseReturn${id}*/`);
        const semicolon = /^\s*;/.exec(uncommented(value, comments).slice(end))?.[0].length ?? 0;
        marks[index].set(end + semicolon, `/*_tseEndReturn${id++}*/`);
      } else if (/^return(?![\w$]|\s*:)/.test(code.slice(i, i + 80))) {
        if (/[\w$.]/.test(value[i - 1] ?? "") || statementEnd(value, i, prior) !== null) continue;
        const outer = openBraces(value.slice(0, i), prior);
        const isInner = outer.some((at) => opensFunction(whole, groups, prior.length + at));
        if (!isInner) open.push({ index, at: i, depth });
      }
    }
  }
  return nodes.map((node, index) => {
    if (node.kind === "text" || marks[index].size === 0) return node;
    const chars = [...node.value.split(""), ""];
    const value = chars.map((ch, i) => (marks[index].get(i) ?? "") + ch).join("");
    return { ...node, value, written: node };
  });
}

function scopedPiece(node: Piece): Piece {
  if (node.kind === "text" || node.literal) return node;
  const value = scopedFunctions(node.value, node.prior);
  return value === node.value ? node : { ...node, value, written: node.written ?? node };
}

function scopedFunctions(value: string, prior: string): string {
  const { mask, closed, code, whole, groups } = scanned(value, prior);
  let out = "";
  for (let i = 0; i < value.length; i++) {
    out += value[i];
    const close = closed.get(i);
    if (!mask[i] || value[i] !== "{" || close === undefined) continue;
    const kind = opensFunction(whole, groups, prior.length + i);
    const body = value.slice(i + 1, close);
    if (kind === null || kind === "sync" || body.trim() === "") continue;
    const inner = condensed(prior + code.slice(0, i + 1));
    const statements = waitedStatements(scopedFunctions(body, inner), inner, false);
    out += `${OPEN_SCOPED_FUNCTION}${statements}${CLOSE_SCOPED_FUNCTION}`;
    i = close - 1;
  }
  return out;
}

interface Scope {
  yields: boolean;
  loops: boolean;
}

interface Operand {
  depth: number;
  kind: "unary" | "assignment" | "sequence";
  close: string;
  order: number;
}

function suspensions(): (step: EmitStep) => EmitStep {
  const levels: { scope: Scope | null; isConcise: boolean }[] = [];
  const pending: Operand[] = [];
  let order = 0;
  let isResuming = false;
  const scopeHere = (): Scope | null => {
    const level = levels.at(-1);
    return level === undefined || level.isConcise ? null : level.scope;
  };
  const push = (scope = scopeHere()): void => void levels.push({ scope, isConcise: false });
  const suspend = (value: string, prior: string, suffix: string): [string, string] => {
    const source = value + suffix;
    const read = scanned(source, prior);
    const { mask, comments, closed, code, whole, groups } = read;
    const text = uncommented(source, comments);
    const opens = new Map<number, string>();
    const closes = new Map<number, Operand[]>();
    const open = (at: number, inserted: string): void => {
      opens.set(at, (opens.get(at) ?? "") + inserted);
    };
    const finish = (operand: Operand, from: number): boolean => {
      const end = operandEnd(read, text, from, operand.kind);
      if (end !== null) closes.set(end, [...(closes.get(end) ?? []), operand]);
      return end !== null;
    };
    const start = (
      from: number,
      kind: Operand["kind"],
      close: string,
      depth = levels.length,
    ): void => {
      const operand = { depth, kind, close, order: order++ };
      if (!finish(operand, from)) pending.push(operand);
    };
    const leave = (at: number, isEmpty: boolean, close: string): void => {
      if (!isEmpty) {
        open(at, OPEN_LEAVE);
        return start(at, "assignment", close);
      }
      const operand = { depth: levels.length, close: `${EMPTY_LEAVE}${close}`, order: order++ };
      closes.set(at, [...(closes.get(at) ?? []), { ...operand, kind: "assignment" }]);
    };
    const resume = (from: number): void => {
      while (pending.at(-1)?.depth === levels.length && finish(pending.at(-1)!, from)) {
        pending.pop();
      }
    };
    if (isResuming) resume(0);
    isResuming = false;
    const ends = new Set(read.substitutions.values());
    for (let i = 0; i < source.length; i++) {
      if (read.substitutions.has(i)) push();
      if (ends.has(i)) levels.pop();
      if (!mask[i]) continue;
      const ch = source[i];
      const level = levels.at(-1);
      if (/[([{]/.test(ch)) {
        const kind = ch === "{" ? opensFunction(whole, groups, prior.length + i) : null;
        const isScoped = source
          .slice(i + 1)
          .trimStart()
          .startsWith(OPEN_SCOPED_FUNCTION.trimStart());
        if (kind === null) push();
        else push(isScoped ? { yields: kind === "generator", loops: false } : null);
        continue;
      }
      if (/[)\]}]/.test(ch)) {
        levels.pop();
        resume(i + 1);
        continue;
      }
      if (level?.isConcise && (/[,;]/.test(ch) || (ch === "\n" && endsLine(code, text, i)))) {
        level.isConcise = false;
      }
      if (level !== undefined && /^=>\s*[^\s{]/.test(code.slice(i, i + 80))) {
        const head = whole.slice(0, prior.length + i + 2);
        const isAsync = /(?<![\w$.])async\s*$/.test(head.slice(0, parametersStart(head, groups)));
        level.isConcise ||= isAsync;
      }
      const scope = scopeHere();
      if (scope === null || /[\w$]/.test(code[i - 1] ?? "")) continue;
      const word = /^(?:await|yield|return)(?![\w$]|\s*:)/.exec(code.slice(i, i + 80))?.[0];
      if (word === undefined || /(?<!\.\.)\.\s*$/.test(code.slice(0, i))) continue;
      const after = i + word.length;
      const head = code.slice(0, i);
      if (word === "await") {
        const using = /^\s+using\s+[^=;\n]*=(?![=>])/.exec(code.slice(after));
        if (/(?<![\w$.])for\s+$/.test(head)) {
          const paren = code.indexOf("(", after);
          const of = /^[^;]*?(?<![\w$.])of(?![\w$])/.exec(code.slice(paren, closed.get(paren)));
          if (of === null) continue;
          scope.loops = true;
          open(paren + of[0].length, OPEN_TICK);
          start(paren + of[0].length, "sequence", CLOSE_TICK, levels.length + 1);
        } else if (using !== null) {
          scope.loops = true;
          open(after + using[0].length, OPEN_TICK);
          start(after + using[0].length, "assignment", CLOSE_TICK);
        } else if (!head.endsWith(OPEN_ENTER)) {
          open(i, OPEN_ENTER);
          open(after, OPEN_LEAVE);
          start(after, "unary", CLOSE_SUSPENDED);
        }
        continue;
      }
      if (!scope.yields) continue;
      const isEmpty = /^[^\S\n]*(?:$|[\n;,)\]}:])/.test(text.slice(after));
      if (word === "return") {
        if (isEmpty) continue;
        open(after, OPEN_AWAITED_RETURN);
        start(after, "sequence", CLOSE_AWAITED_RETURN);
        continue;
      }
      const before = whole.slice(0, prior.length + i);
      const isStatement =
        (opensBlock(head, before) && !/§[{=]\s*$/.test(before)) ||
        (/\n\s*$/.test(head) && endsLine(code, text, head.lastIndexOf("\n")));
      const operand = after + (/^\s*\*/.exec(code.slice(after))?.[0].length ?? 0);
      if (isStatement) {
        const close = scope.loops ? TICK_EXPRESSION : ENTER_EXPRESSION;
        leave(operand, isEmpty, `${CLOSE_LEAVE}${close}`);
        continue;
      }
      open(i, scope.loops ? OPEN_YIELD_TICK : OPEN_YIELD);
      const close = scope.loops ? CLOSE_YIELD_TICK : CLOSE_SUSPENDED;
      leave(operand, isEmpty, close);
    }
    const inserted = (from: number, to: number, isLast: boolean): string => {
      let out = "";
      for (let i = from; i <= to; i++) {
        if (i < to || isLast) {
          const operands = (closes.get(i) ?? []).sort((a, b) => b.order - a.order);
          out += operands.map(({ close }) => close).join("") + (opens.get(i) ?? "");
        }
        if (i < to) out += source[i];
      }
      return out;
    };
    return [
      inserted(0, value.length, suffix === ""),
      suffix === "" ? "" : inserted(value.length, source.length, true),
    ];
  };
  return (step) => {
    const node = step.node as Piece;
    if (node.kind === "text") return step;
    if (node.literal) {
      levels.pop();
      isResuming = !node.value.endsWith("{");
      if (!isResuming) push();
      if (!isResuming || node.continues) return step;
      isResuming = false;
      const length = LITERAL_RE.exec(node.value)?.[0].length ?? 1;
      let closes = "";
      while (pending.at(-1)?.depth === levels.length) closes += pending.pop()!.close;
      for (const ch of node.value.slice(length)) if (/[)}]/.test(ch)) levels.pop();
      const value = `${node.value.slice(0, length)}${closes}${node.value.slice(length)}`;
      return { ...step, node: { ...node, value } };
    }
    const isScoped = scopeHere() !== null;
    if (node.kind === "blockExpr") for (const ch of step.prefix ?? "(") if (/[({]/.test(ch)) push();
    let { value } = node;
    let { awaits } = step;
    if (isScoped && awaits !== false) {
      if (node.kind === "code") value = awaitFlowReads(value, node.prior);
      value = value.replaceAll(AWAIT_VALUE, AWAIT_SCOPED_VALUE);
      awaits = node.kind === "code" ? false : "scoped";
    }
    const isYield = node.kind !== "code" && layoutSection(value, node.prior) !== null;
    const prior = node.kind === "code" ? node.prior : (node.prior ?? "§=");
    const [code, suffix] = isYield ? [value, ""] : suspend(value, prior, step.suffix ?? "");
    if (step.result !== undefined) levels.pop();
    return { ...step, node: { ...node, value: code }, suffix: step.suffix && suffix, awaits };
  };
}

interface Scanned {
  mask: boolean[];
  closed: Map<number, number>;
  code: string;
  whole: string;
  groups: Map<number, number>;
  substitutions: Map<number, number>;
}

function operandEnd(
  read: Scanned,
  text: string,
  from: number,
  kind: Operand["kind"],
): number | null {
  const { mask, closed, code } = read;
  const ends = new Set(read.substitutions.values());
  if (kind === "unary") return unaryEnd(read, from);
  let end = from;
  let conditions = 0;
  for (let i = from; i < code.length; i++) {
    if (ends.has(i)) break;
    const close = closed.get(i);
    if (close !== undefined) i = close;
    else if (mask[i]) {
      const ch = code[i];
      if (/[([{]/.test(ch)) return null;
      if (/[)\]};]/.test(ch) || (ch === "," && kind === "assignment")) break;
      if (ch === "?" && /[.?]/.test(code[i + 1] ?? "")) i++;
      else if (ch === "?") conditions++;
      else if (ch === ":" && conditions-- === 0) break;
      if (ch === "\n" && endsLine(code, text, i)) break;
    }
    if (/\S/.test(code[i])) end = i + 1;
  }
  return end;
}

function unaryEnd({ mask, closed, code, whole, groups }: Scanned, from: number): number | null {
  const offset = whole.length - code.length;
  let at = from;
  const take = (pattern: RegExp): boolean => {
    const length = pattern.exec(code.slice(at))?.[0].length ?? 0;
    at += length;
    return length > 0;
  };
  for (;;) {
    if (take(/^\s*(?:[!~+-]|(?:typeof|void|delete|await|new)(?![\w$]))/) || take(/^\s+/)) continue;
    const cast = code[at] === "<" ? typeArgumentsEnd(code, at) : null;
    if (cast === null) break;
    at = cast;
  }
  if (/^(?:async\s+function|function|class)(?![\w$])/.test(code.slice(at))) {
    const isClass = code.startsWith("class", at);
    for (; at < code.length; at = (closed.get(at) ?? at) + 1) {
      if (!mask[at] || code[at] !== "{") continue;
      if (isClass || opensDeclared(whole, groups, offset + at)) break;
    }
  }
  if (closed.has(at)) at = closed.get(at)! + 1;
  else if (/[([{]/.test(code[at] ?? "")) return null;
  else take(/^(?:§+|\d[\d_]*(?:\.[\d_]*)?(?:e[+-]?\d+)?(?![\w$])|[\w$]+)/i);
  for (;;) {
    if (code[at] === "{" && code[at - 1] === "§") return null;
    if (take(/^[^\S\n]*(?:\+\+|--)/)) return at;
    if (take(/^\s*\??\.\s*#?[\w$]+/) || take(/^[^\S\n]*!(?!=)/)) continue;
    const next = at + /^\s*(?:\?\.\s*)?/.exec(code.slice(at))![0].length;
    if (/[([]/.test(code[next] ?? "") || (code[next] === "§" && closed.has(next))) {
      const close = closed.get(next);
      if (close === undefined) return null;
      at = close + 1;
      continue;
    }
    const types = code[next] === "<" ? typeArgumentsEnd(code, next, /^\s*[(§]/) : null;
    if (types === null) return at;
    at = types;
  }
}

function typeArgumentsEnd(code: string, start: number, follows = /^/): number | null {
  for (let end = code.indexOf(">", start); end !== -1; end = code.indexOf(">", end + 1)) {
    if (!follows.test(code.slice(end + 1)) || code[end - 1] === "=") continue;
    if (typeArgumentsStart(code, end, /$/) === start) return end + 1;
  }
  return null;
}

function* stepsOf(
  nodes: Piece[],
  bufvar: string,
  async: boolean | undefined,
  declare: string,
  waits: boolean,
): Generator<EmitStep> {
  const innerNodes: Extract<Piece, { kind: "blockExpr" }>[] = [];
  const innerAwaits: Awaits[] = [];
  const innerDepths: { functions: number; bodies: number }[] = [];
  const innerBrackets: (number | null)[] = [];
  let braceDepth = 0;
  const functionDepths: OpenFunction[] = [];
  const bodies: { depth: number; scope: string }[] = [];
  const forEachs: { depth: number; awaits: Awaits }[] = [];
  const markedDepths: number[] = [];
  const brackets: Bracket[] = [];
  let sites = 0;
  const answers: number[] = [];
  let isSync = false;
  let isGenerator = false;
  let closesScope = false;
  const scope = (): string => [innerNodes, forEachs, functionDepths].map((s) => s.length).join();
  const awaitsHere = (): Awaits =>
    async === true &&
    functionDepths.at(-1)?.awaits !== false &&
    (innerNodes.length + bodies.length + functionDepths.length > 0 ? "thenable" : true);
  const closeFunctions = (): void => {
    while (braceDepth < (functionDepths.at(-1)?.depth ?? -Infinity)) functionDepths.pop();
    while (braceDepth < (bodies.at(-1)?.depth ?? -Infinity)) bodies.pop();
  };
  const pushFunctions = (value: string, prior: string): { awaits: boolean }[] => {
    const functions = openFunctions(value, prior);
    functionDepths.push(...functions.map((f) => ({ ...f, depth: braceDepth - f.depth })));
    return functions;
  };
  const openedScope = (value: string, prior: string): string => {
    const opened = functionDepths.at(-1);
    if (!async || opened === undefined || openFunctions(value, prior).at(-1)?.awaits !== true)
      return "";
    opened.isScoped = waits;
    return waits ? OPEN_SCOPED_FUNCTION : ` ${DECLARE_VALUE}${declare}`;
  };
  const trackFunctions = (value: string, prior: string, awaited: boolean): void => {
    pushFunctions(value, prior);
    if (!awaited) return;
    functionDepths.push({ depth: braceDepth, awaits: true });
    bodies.push({ depth: braceDepth, scope: scope() });
  };
  const bracketed = (
    value: string,
    prior: string,
    awaits: Awaits = false,
    calls?: BlockCalls,
  ): string => {
    const isSync = awaits === false || calls?.sync === true;
    const { mask, comments } = scanned(value, prior);
    const text = uncommented(value, comments);
    const startsOf = (callees?: Map<number, Callee>): Set<number> =>
      new Set([...(callees?.values() ?? [])].map(({ start }) => start));
    const [starts, waitStarts] = [startsOf(calls?.callees), startsOf(calls?.waited)];
    let chained: [at: number, code: string] | null = null;
    let answered = answers.at(-1) === brackets.length - 1 ? statementEnd(value, 0, prior) : null;
    let settles: [at: number, bracket: Bracket] | null = null;
    const [open, close] = isSync
      ? [OPEN_SYNC_CALL, ""]
      : awaits === "thenable"
        ? [OPEN_THENABLE_CALL, waits ? CLOSE_THENABLE_PENDING : CLOSE_THENABLE_CALL]
        : [OPEN_AWAITED_CALL, waits ? CLOSE_AWAITED_PENDING : CLOSE_AWAITED_CALL];
    let out = "";
    for (let i = 0; i <= value.length; i++) {
      if (answered === i) {
        out += ANSWER[1];
        brackets.length = answers.pop()!;
      }
      if (i === value.length) break;
      if (starts.has(i)) out += open;
      if (waitStarts.has(i)) out += OPEN_WAIT;
      if (chained?.[0] === i) out += chained[1];
      if (mask[i] && /[)\]}]/.test(value[i])) {
        const bracket = brackets.pop();
        const after = text.slice(i + 1);
        out += `${bracket?.before ?? ""}${value[i]}`;
        const settled = /^(?:awaited|tracked)$/.test(bracket?.block ?? "")
          ? settledCall(after)
          : null;
        if (settled !== null) settles = [i + 1 + settled, bracket!];
        else out += bracket?.after ?? "";
        const chain = /^\s*!?\s*(?=(\.|[[(]))/.exec(after);
        if (bracket?.optional && settles === null && chain !== null) {
          chained = [i + 1 + chain[0].length, chain[1] === "." ? "?" : "?."];
        }
        if (answers.at(-1) === brackets.length - 1) answered = statementEnd(value, i + 1, prior);
        continue;
      }
      out += value[i];
      if (!mask[i] || !/[([{]/.test(value[i])) continue;
      if (settles?.[0] === i) {
        brackets.push(settles[1]);
        settles = null;
        continue;
      }
      const waited = calls?.waited.get(i);
      const called = calls?.callees.get(i) ?? waited;
      const name = /(?:([\w$]+)|[)\]])\s*$/.exec(value.slice(0, i));
      const isTracked = isSync && called !== undefined && waited === undefined;
      const site = isTracked ? sites++ % SITES.length : undefined;
      const closes = site === undefined ? close : CLOSE_SYNC_CALLS[site];
      brackets.push({
        before: "",
        after: waited !== undefined ? CLOSE_WAIT : called !== undefined ? closes : "",
        optional: called?.optional === true,
        takesBlock: value[i] === "(" && (called ?? name) !== null && name?.[1] !== "forEach",
        block:
          waited !== undefined || calls?.readers.has(i)
            ? "sync"
            : called !== undefined
              ? isSync
                ? "tracked"
                : "awaited"
              : null,
        site,
      });
    }
    return out;
  };
  const awaitedBlock = (
    value: string,
    prior: string,
    awaits: Awaits,
    calls: BlockCalls,
  ): [value: string, awaited: boolean] => {
    const opened = bracketed(value, prior, awaits, calls);
    const body = brackets.at(-1)!;
    const call = brackets
      .slice(0, -1)
      .reverse()
      .find((bracket) => bracket.block !== null);
    const awaited =
      call?.block === "tracked"
        ? !calls.sync || calls.callees.size > 0
        : awaits !== false && !calls.sync && call?.block === "awaited";
    const marks = ARROW_BLOCK_RE.test(value) && brackets.at(-2)?.takesBlock === true;
    Object.assign(body, {
      before: awaited
        ? (waits ? WAIT_STATEMENT : "") +
          (call!.site !== undefined ? CLOSE_SYNC_BLOCKS[call!.site] : CLOSE_BLOCK)
        : "",
      after: marks ? ")" : "",
      block: "sync",
    });
    const block = marks ? markedBlock(opened) : opened;
    const open = waits ? OPEN_SCOPED_BLOCK : OPEN_BLOCK;
    return [awaited ? `${block} ${open}${declare} try {` : block, awaited];
  };
  const awaitedCode = (node: Piece, awaits: Awaits, index: number): Piece => {
    if (node.kind !== "code") return node;
    if (node.literal) {
      brackets.pop();
      braceDepth--;
      closeFunctions();
      const isAnswer = !node.continues && answers.at(-1) === brackets.length - 1;
      if (isAnswer) brackets.length = answers.pop()!;
      if (!node.value.endsWith("{"))
        return isAnswer ? { ...node, value: `${node.value}${ANSWER[1]}` } : node;
      braceDepth++;
      if (brackets.length > 0) bracketed("{", node.prior);
      return node;
    }
    const previous = nodes[index - 1];
    const resumes = previous?.kind === "code" && previous.literal === true;
    const isOperand = resumes && previous.value.endsWith("{");
    const original = node.value;
    const closes = withoutComments(original).trimStart().startsWith("}");
    const forEach = forEachs[forEachs.length - 1];
    const closesForEach = closes && braceDepth === forEach?.depth;
    const closesMark = closes && braceDepth === markedDepths[markedDepths.length - 1];
    if (!resumes) isSync = closesMark;
    const brace = closesMark ? withoutComments(node.value).indexOf("}") + 1 : 0;
    if (closesMark) {
      markedDepths.pop();
      node = { ...node, value: `${node.value.slice(0, brace)})${node.value.slice(brace)}` };
    }
    if (closes) {
      braceDepth--;
      const closed = functionDepths.at(-1);
      closesScope = closed?.isScoped === true && braceDepth < closed.depth;
      closeFunctions();
      braceDepth++;
      awaits = awaitsHere();
    }
    isGenerator = functionDepths.at(-1)?.yields === true;
    braceDepth += netBraceDepth(original, node.prior);
    closeFunctions();
    if (closesForEach) {
      if (brackets.length > 0) bracketed(original, node.prior);
      forEachs.pop();
      return { ...node, value: forEachClose(node.value, forEachs.length, forEach.awaits, declare) };
    }
    if (awaits === false) {
      node = {
        ...node,
        value: node.value.replace(RETURN_MARK_RE, (mark, end) => (end ? mark : "")),
      };
    }
    const isBody = bodies.at(-1)?.scope === scope();
    const [answer, isOpen] = isBody ? assignedAnswers(node.value, node.prior) : [node.value, false];
    node = { ...node, value: answer };
    const isWaited =
      waits && awaits !== false && !isOperand && openParameters(node.value, nodes, index) === null;
    let [before, last] = awaitedStatements(
      node.value,
      isOperand || isWaited ? false : awaits,
      node.prior,
    );
    if (isWaited) {
      const { mask, comments } = scanned(last, node.prior);
      const from = opensBody(last, node.prior)
        ? (statementEnds(last, mask, comments).at(-1) ?? -1) + 1
        : last.length;
      [before, last] = [last.slice(0, from), last.slice(from)];
    }
    const prior =
      before === "" ? node.prior : condensed(node.prior + scanned(before, node.prior).code);
    if (isWaited && brace > 0 && before.length > brace) {
      const waited = waitedStatements(before.slice(0, brace) + before.slice(brace + 1), node.prior);
      const at = withoutComments(waited).indexOf("}") + 1;
      before = `${waited.slice(0, at)})${waited.slice(at)}`;
    } else if (isWaited) before = waitedStatements(before, node.prior);
    const isTracked = !closesMark && brackets.length > 0;
    if (isOpen && last === "") answers.push(brackets.length);
    const leading = isTracked ? bracketed(before, node.prior) : before;
    if (isOpen && last !== "") answers.push(brackets.length);
    const count = (): void => {
      if (brackets.length === 0) return;
      if (isTracked) bracketed(last, prior);
      else bracketed(original, node.prior);
    };
    const withLast = (value: string): Piece => ({ ...node, value: leading + value });
    const value = last.trimEnd();
    if (!FUNCTION_BLOCK_RE.test(value)) {
      const functions = pushFunctions(original, node.prior);
      if (functions.at(-1)?.awaits === true && value.endsWith("{")) {
        const opener = isTracked ? bracketed(value, prior) : (count(), value);
        return withLast(opener + openedScope(original, node.prior));
      }
      if (brackets.length === 0) return withLast(last);
      if (!closesMark) return withLast(bracketed(last, prior));
      count();
      return withLast(last);
    }
    const marked = (value: string): string => {
      if (!takesBlock(value, prior)) return value;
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
    const calls = blockCalls(value, prior);
    if (calls.callees.size > 0) enterParameters(calls, openParameters(value, nodes, index));
    dropReaders(calls);
    if (!waits || awaits === false) calls.waited.clear();
    const isPlain = (awaits === false || calls.sync) && isTextOnly(nodes, index);
    if (async !== true || isPlain) calls.callees.clear();
    if (!isSync && (brackets.length > 0 || calls.callees.size + calls.waited.size > 0)) {
      const separator =
        awaits !== false && calls.callees.size > 0 && calls.isStatement && !isOperand
          ? separatorAfter(before, node.prior)
          : "";
      const [block, awaited] = awaitedBlock(value, prior, awaits, calls);
      trackFunctions(original, node.prior, awaited);
      return withLast(separator + block + (awaited ? "" : openedScope(original, node.prior)));
    }
    count();
    pushFunctions(original, node.prior);
    return withLast(marked(last) + openedScope(original, node.prior));
  };
  const ended = (node: Piece): Piece =>
    node.ends ? { ...node, value: `${node.value.trimEnd()};` } : node;
  const codeStep = (node: Piece, awaits: Awaits, index: number): Omit<EmitStep, "bufRef"> => {
    [isGenerator, closesScope] = [false, false];
    let code = ended(awaitedCode(node, awaits, index));
    if (closesScope) code = { ...code, value: `${CLOSE_SCOPED_FUNCTION}${code.value}` };
    return { node: code, source: node, awaits: isGenerator ? false : awaits };
  };
  for (const [index, node] of nodes.entries()) {
    const insideBlock = innerNodes.length > 0;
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
      const { isLast } = node.tag!;
      const base = brackets.length;
      const opener = awaits ? withoutAwait(node.value).trimEnd() : node.value;
      const calls = blockCalls(opener.trimEnd(), node.prior);
      enterParameters(calls, openParameters(opener, nodes, index));
      const isSync = awaits === false || calls.sync;
      const wraps =
        !isLast ||
        (waits && awaits !== false) ||
        (isSync
          ? async === true && !isTextOnly(nodes, index) && calls.callees.size > calls.readers.size
          : calls.callees.size > (calls.isStatement ? 1 : 0) ||
            calls.awaited ||
            calls.readers.size > 0);
      if (isSync) dropReaders(calls);
      else calls.readers.clear();
      if (async !== true || (isSync && isTextOnly(nodes, index))) calls.callees.clear();
      if (!waits || awaits === false) calls.waited.clear();
      const [wrapped, awaited] = wraps
        ? awaitedBlock(opener.trimEnd(), node.prior, awaits, calls)
        : ["", false];
      const isTracked = awaited || !isLast || calls.waited.size > 0;
      if (!isTracked) brackets.length = base;
      if (!isLast) braceDepth += netBraceDepth(opener, node.prior);
      innerNodes.push(node);
      innerAwaits.push(awaits);
      innerBrackets.push(isLast && isTracked ? base : null);
      innerDepths.push({ functions: functionDepths.length, bodies: bodies.length });
      if (isLast) {
        const depth = -Infinity;
        if (isSync) functionDepths.push({ depth, awaits: awaited });
        if (awaited) bodies.push({ depth: braceDepth, scope: scope() });
      } else trackFunctions(opener, node.prior, awaited);
      const block = markedBlock(opener);
      const value = isTracked
        ? wrapped
        : awaits
          ? `${block}${waits ? OPEN_SCOPED_BODY : OPEN_BODY}${declare}`
          : block;
      const prefix = awaits ? OPEN_CALL : undefined;
      yield { node: { ...node, value }, source: node, bufRef, awaits, prefix, raw: node.raw };
    } else if (node.kind === "code" && insideBlock) {
      if (node.tag !== undefined) {
        const { isLast, unclosed } = node.tag;
        const close = node.value.trim();
        const whole = isLast ? "" : withoutComments(close).trim().replace(/;$/, "");
        const closed = { ...node, value: whole + ")".repeat(unclosed) };
        const last = isLast ? node : awaitedCode(closed, awaits, index);
        const { raw } = innerNodes.pop()!;
        const base = innerBrackets.pop()!;
        const callParens = isLast ? ")".repeat(unclosed + (base === null ? 1 : 0)) : "";
        const depths = innerDepths.pop()!;
        functionDepths.length = Math.min(functionDepths.length, depths.functions);
        bodies.length = Math.min(bodies.length, depths.bodies);
        if (innerAwaits.pop()!) {
          let value = isLast ? `${waits ? CLOSE_SCOPED_BODY : CLOSE_BODY}${close}` : last.value;
          const awaitCall = waits ? AWAIT_SCOPED_CALL : AWAIT_CALL;
          let suffix = `${callParens}${awaitCall}`;
          if (isLast && base !== null) {
            value = bracketed(close.replace(/;\s*$/, "") + callParens, node.prior);
            suffix = awaitCall;
            brackets.length = base;
          }
          yield {
            node: { ...node, value },
            source: node,
            bufRef: innerNodes.length > 0 ? bufvar : "_ob",
            awaits: false,
            suffix,
            result: "_tseR",
            raw,
          };
        } else if (isLast && base !== null) {
          const value = bracketed(close.replace(/;\s*$/, "") + callParens, node.prior);
          brackets.length = base;
          yield { node: { ...node, value }, source: node, bufRef, awaits: false, suffix: ");" };
        } else {
          yield { node: last, bufRef, awaits: false, suffix: `${callParens});` };
        }
      } else {
        yield { ...codeStep(node, awaits, index), bufRef: bufvar };
      }
    } else if (waits && awaits !== false && isWaitedValue(node)) {
      const value = `${OPEN_OUTPUT}${node.value}${CLOSE_OUTPUT}`;
      yield { node: { ...node, value }, source: node, bufRef, awaits };
    } else {
      const before =
        waits && awaits !== false && node.kind === "text" ? WAIT_BEFORE_TEXT : undefined;
      yield { ...codeStep(node, awaits, index), bufRef, before };
    }
  }
  if (innerNodes.length > 0) {
    throw new TseSyntaxError(
      `TSE: ${innerNodes.length} block-expr tag(s) were never closed — missing <% } %> or <% }) %>`,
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
  for (const { node, bufRef, awaits, prefix, suffix, result, raw, before } of emitSteps(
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
      push((before ?? "") + emitNode(node, exprAppend, bufRef, awaits, options), node.srcLine);
    }
  }
  code += "\n";
  if (options.postamble) code += options.postamble + " ";
  code += "return _ob;\n}\n";
  return { code, mappings: lineMappings };
}

const YIELD_EXPR_RE = /^\s*yield(?:(\s*)\(([\s\S]*)\)|(\s[\s\S]*?))?\s*;?\s*$/;

const OPERATOR_RE =
  /^(?:\s|\/\*[\s\S]*?\*\/|\/\/.*\n)*(?:[+\-/](?=\s)|[*%&|^?>=]|!=|<|\.(?![\d.])|(?:in|instanceof|as|satisfies)\s+[\w$({["'`])/;

function startsCast(section: string): boolean {
  const { code } = scanned(section);
  const at = code.search(/\S/);
  if (!/^<[^\s<=]/.test(code.slice(at))) return false;
  return typeArgumentsEnd(code, at, /^\s*[\w$§({[<!~+-]/) !== null;
}

/** @noRailsEquivalent PERMANENT */
export function layoutSection(value: string, prior = ""): string | null {
  if (/^\s*yield/.test(value)) value = withoutTrailingComments(value);
  const m = YIELD_EXPR_RE.exec(value);
  if (m === null || isInGenerator(prior)) return null;
  const trimmed = (section: string): string =>
    section.trim() === "" ? "" : section.replace(/^[^\S\n]+|[^\S\n]+$/g, "");
  if (m[2] !== undefined) {
    const open = value.indexOf("(");
    const close = closingParen(value, codeMask(value), open);
    if (close === value.lastIndexOf(")")) return trimmed(`${m[1]} ${m[2]}`);
    return m[1] === "" ? null : trimmed(m[1] + value.slice(open).replace(/\s*;?\s*$/, ""));
  }
  const section = m[3] ?? "";
  return OPERATOR_RE.test(section) && !startsCast(section) ? null : trimmed(section);
}

function blockCall(value: string, prior = "§="): string {
  const section = layoutSection(value, prior);
  if (section === null) return sectionCalls(value, prior);
  const code = withoutTrailingComments(value);
  if (section === "" && !withoutComments(code).includes("(")) return value;
  const comment = value.slice(code.length);
  return `_(${sectionCalls(section, prior)})${comment.trim() === "" ? "" : comment}`;
}

function sectionCalls(value: string, prior: string): string {
  if (!value.includes("yield")) return value;
  const read = scanned(value, prior);
  const { mask, whole } = read;
  return value.replace(/(?<![\w$.])yield(?=\s*\()/g, (word, at: number) =>
    mask[at] &&
    !isInGenerator(whole.slice(0, prior.length + at)) &&
    propertyName(read, prior, at) === null
      ? "_"
      : word,
  );
}

function emitNode(
  node: EmitStep["node"],
  exprAppend: string,
  bufRef: string,
  awaits: Awaits = false,
  { putCmd, insertCmd }: EmitJsOptions = {},
): string {
  const expr =
    node.kind === "expr" || node.kind === "rawExpr"
      ? blockCall(node.value, node.prior)
      : node.value;
  const value = awaitedValue(expr, awaits, node.prior);
  switch (node.kind) {
    case "text":
      return `${putCmd ?? `${bufRef}.safeAppend`}(${JSON.stringify(node.value)});`;
    case "code": {
      const t = node.value.trimEnd();
      return (
        (awaits ? awaitFlowReads(node.value, node.prior) : node.value) +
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
