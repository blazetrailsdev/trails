import ts from "typescript-5";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import {
  decodeLineMappings,
  awaitFlowReads,
  awaitedValue,
  INSERTIONS,
  emitSteps,
  BLOCK_MARK,
  CATCH_MARK,
  FINALLY_MARK,
  CONTEXT,
  parse,
  parseLocalsSignature,
  LocalsSignatureError,
  isInGenerator,
  layoutSection,
  withoutTrailingComments,
  type Awaits,
  type EmitStep,
  type TseAst,
  type LocalEntry,
  type LineMapping,
} from "@blazetrails/tse-compiler";
import type { LineDelta } from "@blazetrails/tsc-core";

export { decodeLineMappings, parseLocalsSignature };
export { LocalsSignatureError as TseLocalsSignatureError };

export function localsParamType(ast: TseAst, locals: LocalEntry[]): string {
  if (ast.typesAnnotation !== null) return ast.typesAnnotation;
  if (ast.localsSignature === null) return "Record<string, unknown>";
  const keyrest = locals.some((l) => l.rest);
  const keywords = locals.filter((l) => !l.rest);
  if (keywords.length === 0) {
    return keyrest ? "Record<string, unknown>" : "Record<string, never>";
  }
  const fields = keywords.map((l) => `${l.name}${l.defaultExpr ? "?" : ""}: unknown`);
  if (keyrest) return `{ ${fields.join("; ")}; [key: string]: unknown }`;
  return `{ ${fields.join("; ")} }`;
}

function destructureLines(locals: LocalEntry[]): string[] {
  const bound = locals.filter((l) => l.bound !== false);
  if (bound.length === 0) return [];
  const keywords = locals.filter((l) => !l.rest);
  const rest = bound.find((l) => l.rest);
  const pieces = keywords
    .filter((l) => l.bound !== false || rest)
    .map((l) => {
      const target = l.bound === false ? `${JSON.stringify(l.name)}: __${l.name}` : l.name;
      return l.defaultExpr === null ? target : `${target} = ${l.defaultExpr}`;
    });
  if (rest) pieces.push(`...${rest.name}`);
  const voids = `  ${bound.map((l) => `void ${l.name};`).join(" ")}`;
  return [`  const { ${pieces.join(", ")} } = localAssigns;`, voids];
}

type EmittedLine = [
  code: string,
  node: EmitStep["node"],
  source?: TseAst["nodes"][number],
  written?: string,
];

function emitNodes(nodes: TseAst["nodes"], escapeIgnore = false): EmittedLine[] {
  const lines: EmittedLine[] = [];
  for (const { node, source, bufRef, awaits, prefix, suffix, result, raw, before } of emitSteps(
    nodes,
    "context.outputBuffer",
    true,
    true,
  )) {
    const append = `${bufRef}.${raw === true || escapeIgnore ? "safeExprAppend" : "append"}`;
    if (node.kind === "blockExpr") {
      lines.push([`  ${prefix ?? `${append}(`}${node.value.trim()}`, node, source]);
    } else if (suffix !== undefined) {
      const appended = result === undefined ? "" : ` ${append}(${result}); }`;
      const close = node.value.trim().replace(/;\s*$/, "");
      lines.push([`  ${close}${suffix}${appended}`, node, source]);
    } else {
      const code = emitNode(node, bufRef, awaits, escapeIgnore);
      lines.push([
        before === undefined ? code : `  ${before}${code.trimStart()}`,
        node,
        source,
        writtenValue(node, awaits),
      ]);
    }
  }
  return lines;
}

const LONGEST_FIRST = [...INSERTIONS].sort((a, b) => b.length - a.length);

const AWAIT_RE = /^await(?![\w$])\s*/;

const YIELD_RE = /(?<![\w$.])yield(?![\w$])(\s*\()?/y;

function rewrittenYield(
  source: string,
  i: number,
  emitted: string,
  j: number,
): [length: number, written: number] | null {
  YIELD_RE.lastIndex = i;
  const m = YIELD_RE.exec(source);
  if (m === null) return null;
  if (m[1] !== undefined && emitted.startsWith("_(", j)) return [m[0].length - 1, 1];
  const written = m[1] === undefined ? "context.yield()" : "context.yield";
  return emitted.startsWith(written, j) ? ["yield".length, written.length] : null;
}

function insertionRuns(source: string, emitted: string): [srcCol: number, genCol: number][] {
  const verbatim = source.trim() === "" ? -1 : emitted.indexOf(source.trim());
  if (verbatim > 0) {
    const start = source.length - source.trimStart().length;
    return [
      [start, verbatim],
      [source.trimEnd().length, emitted.length],
    ];
  }
  const runs: [number, number][] = [];
  const shorthand = "yield: context.yield()";
  let i = 0;
  let inRun = false;
  for (let j = 0; j < emitted.length;) {
    YIELD_RE.lastIndex = i;
    if (
      emitted.startsWith(shorthand, j) &&
      YIELD_RE.test(source) &&
      !source.startsWith("yield:", i)
    ) {
      const end = i + "yield".length;
      runs.push([i, j], [end, j + "yield".length], [i, j + "yield: ".length]);
      inRun = false;
      i = end;
      j += shorthand.length;
      continue;
    }
    const yielded = rewrittenYield(source, i, emitted, j);
    if (yielded !== null) {
      runs.push([i, j]);
      inRun = false;
      i += yielded[0];
      j += yielded[1];
      continue;
    }
    const awaited = AWAIT_RE.exec(source.slice(i))?.[0];
    const keeps = awaited !== undefined && AWAIT_RE.test(emitted.slice(j));
    const inserted = LONGEST_FIRST.find(
      (word) =>
        emitted.startsWith(word, j) && !source.startsWith(word, i) && !(keeps && word === "await "),
    );
    if (inserted !== undefined) {
      inRun = false;
      j += inserted.length;
      continue;
    }
    if (awaited !== undefined && !keeps) {
      inRun = false;
      i += awaited.length;
      continue;
    }
    if (emitted[j] !== source[i] && i < source.length && emitted.includes(source[i], j)) {
      inRun = false;
      j++;
      continue;
    }
    if (!inRun) runs.push([i, j]);
    inRun = true;
    i++;
    j++;
  }
  runs.push([i, emitted.length]);
  return runs;
}

const OPENER_RE =
  /^\s*(?:(?:_ob|context\.outputBuffer)\.\w+\((?:await \(|\(_tse(?:V|Q\(\)\.t|U\(\)\.v) = \()?)?/u;

function withoutTail(value: string): string {
  return withoutTrailingComments(value.trim()).replace(/\s*;$/, "");
}

function lineMappings(
  genLine: number,
  code: string,
  node: EmitStep["node"],
  source: TseAst["nodes"][number] = node,
  written: string = node.value,
): LineMapping[] {
  if (source.kind === "text" || node.kind === "text") return tagMappings(genLine, code, node);
  const isOutput = node.kind === "expr" || node.kind === "rawExpr";
  const section = isOutput ? layoutSection(node.value.trim(), node.prior) : null;
  const isUnchanged = section === "" || written.trim() === node.value.trim();
  if (source.value === node.value && isUnchanged) {
    return tagMappings(genLine, code, node);
  }
  const base = tagMappings(genLine, code, { ...node, value: source.value });
  const text = section === null ? source.value.trim() : withoutTail(source.value);
  const opened = text.replace(/^(yield\s*\n\s*)\(/, "$1 ");
  const srcLines = (section && opened.includes(section) ? opened : text).split("\n");
  const genLines = (section === null ? written.trim() : withoutTail(written)).split("\n");
  const first = base.find((m) => m.genLine === genLine);
  const from = section ? srcLines[0].lastIndexOf(section.split("\n")[0]) : 0;
  const to = section ? "context.yield(".length : 0;
  const isBare = section !== null && withoutTail(node.value).endsWith(section);
  const isOneLine = section !== null && section !== "" && !section.includes("\n");
  const srcFirst = srcLines[0].slice(from, isOneLine ? from + section.length : undefined);
  const genFirst = genLines[0].slice(to, isOneLine ? -1 : undefined);
  const line = code.split("\n")[0];
  const found = line.indexOf(genLines[0], OPENER_RE.exec(line)?.[0].length);
  const at = found === -1 ? line.indexOf(genLines[0]) : found;
  return base.flatMap((m) => {
    const i = m.genLine - genLine;
    if (i === 0 && first !== undefined && at !== -1) {
      return m === first
        ? insertionRuns(srcFirst, genFirst).map(([sc, gc]) => ({
            genLine,
            srcLine: m.srcLine,
            genCol: at + to + gc,
            srcCol: (first.srcCol ?? 0) + from + sc,
          }))
        : [];
    }
    if (i > 0 && m.genCol === 0 && srcLines[i] !== genLines[i]) {
      const end = isBare && i === genLines.length - 1 ? -1 : undefined;
      return insertionRuns(srcLines[i] ?? "", genLines[i]?.slice(0, end) ?? "").map(([sc, gc]) => ({
        genLine: m.genLine,
        srcLine: m.srcLine,
        genCol: gc,
        srcCol: sc,
      }));
    }
    if (i > 0 && m.genCol !== 0 && srcLines[i] !== genLines[i]) return [];
    return [m];
  });
}

function tagMappings(genLine: number, code: string, node: EmitStep["node"]): LineMapping[] {
  const pieces = code.split("\n");
  const tagCol = node.kind === "text" ? 0 : (node.srcCol ?? 0);
  const lead = node.kind === "text" ? [""] : (/^\s*/.exec(node.value)?.[0] ?? "").split("\n");
  const srcLine = node.srcLine + lead.length - 1;
  const valueCol = lead.length === 1 ? tagCol + lead[0].length : lead[lead.length - 1].length;
  const value = node.kind === "text" ? "" : node.value.trim();
  const yielded =
    node.kind === "expr" || node.kind === "rawExpr" ? layoutSection(value, node.prior) : null;
  const anchor = yielded === null ? value.split("\n")[0] : "context.yield";
  const emitted = OPENER_RE.exec(pieces[0])?.[0].length ?? 0;
  const at = node.kind === "text" ? 0 : pieces[0].indexOf(anchor, emitted);
  const srcCol = valueCol;
  const valueLines = (yielded === null ? value : withoutTail(value)).split("\n");
  const srcEnd = valueCol + (yielded === null ? anchor.length : valueLines[0].length);
  return pieces.flatMap((piece, i) => {
    if (i > 0) {
      const end = (valueLines[i] ?? piece).length;
      return [
        { genLine: genLine + i, srcLine: srcLine + i, genCol: 0, srcCol: 0 },
        { genLine: genLine + i, srcLine: srcLine + i, genCol: end, srcCol: end },
      ];
    }
    if (at === -1) return [{ genLine, srcLine, genCol: piece.length, srcCol }];
    if (node.kind === "text") return [{ genLine, srcLine, genCol: at, srcCol }];
    return [
      { genLine, srcLine, genCol: at, srcCol },
      { genLine, srcLine, genCol: at + anchor.length, srcCol: srcEnd },
    ];
  });
}

function contextYield(value: string, prior?: string): string {
  const section = layoutSection(value, prior);
  return section === null
    ? embeddedYields(value, prior)
    : `context.yield(${embeddedYields(section, prior)})${value.slice(withoutTrailingComments(value).length)}`;
}

const YIELD_NAME = "_tseY";

function embeddedYields(value: string, prior?: string): string {
  if (!value.includes("yield") || isInGenerator(prior)) return value;
  const parsed = (text: string): ts.SourceFile =>
    ts.createSourceFile("expr.ts", `_(${text}\n)`, ts.ScriptTarget.ESNext, true);
  const own = new Set<number>();
  const visitOwn = (node: ts.Node, sf: ts.SourceFile, isOwn: boolean): void => {
    if (ts.isYieldExpression(node) && isOwn) own.add(node.getStart(sf) - 2);
    const inner = ts.isFunctionLike(node) ? "asteriskToken" in node && !!node.asteriskToken : isOwn;
    ts.forEachChild(node, (child) => visitOwn(child, sf, inner));
  };
  const original = parsed(value);
  visitOwn(original, original, false);
  const sf = parsed(
    value.replace(/(?<![\w$])yield(?![\w$])/g, (word, at: number) =>
      own.has(at) ? word : YIELD_NAME,
    ),
  );
  const sites: [start: number, end: number, read: string][] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && node.text === YIELD_NAME && isReference(node)) {
      const called = ts.isCallExpression(node.parent) && node.parent.expression === node;
      const key = ts.isShorthandPropertyAssignment(node.parent) ? "yield: " : "";
      const read = `${key}context.yield${called ? "" : "()"}`;
      sites.push([node.getStart(sf) - 2, node.getEnd() - 2, read]);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  let out = value;
  for (const [start, end, read] of sites.reverse()) {
    out = `${out.slice(0, start)}${read}${out.slice(end)}`;
  }
  return out;
}

function writtenValue(node: EmitStep["node"], awaits: Awaits): string {
  if (node.kind === "text") return node.value;
  const value = node.value.trim();
  if (node.kind === "code") return awaits ? awaitFlowReads(value, node.prior) : value;
  const yielded = contextYield(value, node.prior);
  return awaits && awaits !== "scoped" ? awaitFlowReads(yielded, node.prior) : yielded;
}

function emitNode(
  node: EmitStep["node"],
  bufRef: string,
  awaits: Awaits,
  escapeIgnore: boolean,
): string {
  const endsLine = /\n\s*$/.test(node.value);
  if (node.kind !== "text") node = { ...node, value: node.value.trim() };
  const value = (expr: string): string => {
    const isCommented = withoutTrailingComments(`${expr})`) !== `${expr})`;
    return awaitedValue(isCommented && endsLine ? `${expr}\n` : expr, awaits, node.prior);
  };
  switch (node.kind) {
    case "text":
      return `  ${bufRef}.safeAppend(${JSON.stringify(node.value)});`;
    case "code": {
      const t = node.value.trimEnd();
      const needsSemi = !(node.continues || t.endsWith(";") || t.endsWith("{") || t.endsWith("}"));
      return `  ${awaits ? awaitFlowReads(node.value, node.prior) : node.value}${needsSemi ? ";" : ""}`;
    }
    case "expr":
      return `  ${bufRef}.${escapeIgnore ? "safeExprAppend" : "append"}(${value(contextYield(node.value, node.prior))});`;
    case "rawExpr":
      return `  ${bufRef}.safeExprAppend(${value(contextYield(node.value, node.prior))});`;
    case "blockExpr":
      return `  ${bufRef}.append(${node.value}`;
    default:
      throw new Error(`unreachable: unknown node kind`);
  }
}

function buildPreamble(withTopLevel: boolean, withBlock: boolean, withContext: boolean): string {
  return [
    "/* virtualized from .tse — phase 2b trails-tsc plugin */",
    `import type { TemplateRegistry, TemplateLocals, RenderOptions, DeriveLocalName } from "@blazetrails/actionview";`,
    ...(withBlock
      ? [
          'import { block as __blockMark } from "@blazetrails/ruby-compat";',
          `const ${BLOCK_MARK} = __blockMark as (<F extends (...args: any[]) => unknown>(fn: F) => F) & { track: { <T = never>(self: any, block: () => Promise<{ v: T }>, calls: any, site?: number): T; <T>(self: any, block: () => Promise<{ v: T } | undefined>, calls: any, site?: number): T | undefined; (self: any, block: () => Promise<void>, calls: any, site?: number): void; <R>(self: any, block: () => Promise<R>, calls: any, site?: number): R extends { v: infer T } ? T : undefined } };`,
        ]
      : []),
    ...(withContext
      ? [`import { getAsyncContext as ${CONTEXT} } from "@blazetrails/ruby-compat";`]
      : []),
    ...(withTopLevel
      ? [
          'import { TopLevel } from "@blazetrails/actionview";',
          'import type { ConstantTable } from "@blazetrails/actionview";',
        ]
      : []),
    "interface SafeString { readonly __safeStringBrand: unique symbol }",
    "interface OutputBuffer extends SafeString {",
    "  safeAppend(s: string): void;",
    "  append(value: unknown): void;",
    "  safeExprAppend(value: unknown): void;",
    "}",
    "interface RenderContext {",
    "  readonly outputBuffer: OutputBuffer;",
    "  capture(callback: () => unknown): Promise<SafeString | null>;",
    "  concat(value: unknown): void;",
    "  raw(value: unknown): SafeString;",
    "  yield(section?: string): SafeString;",
    "  contentFor(name: string, callback: () => unknown): Promise<SafeString | null>;",
    "  render<O extends object = {}>(options?: O extends { partial: unknown } ? never : O, locals?: Record<string, unknown> | (() => unknown), block?: () => unknown): SafeString | string | Uint8Array | null | Promise<SafeString | string | Uint8Array | null>;",
    "  render<P extends string, A extends string = DeriveLocalName<P>, C = undefined>(options: { partial: P; collection?: C; as?: A; cached?: unknown } & ([C] extends [undefined] ? unknown extends C ? Extract<RenderOptions<P, A>, { collection: unknown }> : Exclude<RenderOptions<P, A>, { collection: unknown }> : Extract<RenderOptions<P, A>, { collection: unknown }>)): SafeString | string | Uint8Array | null | Promise<SafeString | string | Uint8Array | null>;",
    "  render<P extends string>(options: P, ...rest: P extends keyof TemplateRegistry ? {} extends TemplateLocals<TemplateRegistry[P]> ? [locals?: TemplateLocals<TemplateRegistry[P]>, block?: () => unknown] : [locals: TemplateLocals<TemplateRegistry[P]>, block?: () => unknown] : [locals?: Record<string, unknown>, block?: () => unknown]): SafeString | string | Uint8Array | null | Promise<SafeString | string | Uint8Array | null>;",
    "  [key: string]: unknown;",
    "}",
    "",
  ].join("\n");
}

export interface VirtualizeTseResult {
  ts: string;
  deltas: readonly LineDelta[];
  mappings: readonly LineMapping[];
}

export interface TseScope {
  view: string;
  assigns?: string;
  locals?: string;
  typesAnnotation?: string | null;
  resolved?: boolean;
  escapeIgnore?: boolean;
  localsSignature?: string | null;
  trim?: boolean;
  preamble?: string;
  postamble?: string;
}

export interface HandlerTemplate {
  handler: object;
  type?: unknown;
  format?: string | null;
}

export function tseHandlerScope(
  template: HandlerTemplate,
): Pick<TseScope, "escapeIgnore" | "trim" | "preamble" | "postamble"> {
  const ctor = template.handler.constructor as unknown as {
    escapeIgnoreList: string[];
    tseTrimMode: string;
  };
  const options: Pick<TseScope, "escapeIgnore" | "trim" | "preamble" | "postamble"> = {
    escapeIgnore:
      template.format != null && ctor.escapeIgnoreList.some((type) => rbEqual(type, template.type)),
    trim: ctor.tseTrimMode === "-",
  };
  if (template.format === ":html") {
    options.preamble =
      'if (__view.annotateRenderedViewWithFilenames) _ob.safeAppend("<!-- BEGIN " + __shortIdentifier + "\\n-->");';
    options.postamble =
      'if (__view.annotateRenderedViewWithFilenames) _ob.safeAppend("<!-- END " + __shortIdentifier + " -->");';
  }
  return options;
}

export function virtualizeTse(source: string, scope?: TseScope): string {
  return virtualizeTseWithDeltas(source, scope).ts;
}

export function virtualizeTseWithDeltas(source: string, scope?: TseScope): VirtualizeTseResult {
  const ast = parse(source, scope?.trim !== false);
  ast.typesAnnotation = scope?.typesAnnotation ?? ast.typesAnnotation;
  ast.localsSignature ??= scope?.localsSignature ?? null;
  const locals =
    ast.localsSignature === null ? [] : parseLocalsSignature(ast.localsSignature, ast.localsLine);
  const localsType = localsParamType(ast, locals);
  const emitted = emitNodes(ast.nodes, scope?.escapeIgnore === true);
  const body = emitted.map(([code]) => code);

  const header: string[] = [
    buildPreamble(
      scope !== undefined,
      body.some((code) => code.includes(BLOCK_MARK)),
      body.some((code) => code.includes(`${CONTEXT}()`)),
    ),
  ];
  if (scope !== undefined) {
    header.push(...scopeTypes(scope, ast.localsSignature !== null || scope.resolved === true));
  }
  header.push(
    "export default async function render(",
    ...(scope === undefined ? [] : ["  this: Assigned,"]),
    "  context: RenderContext,",
    `  localAssigns: ${localsType},`,
    "  __block?: (...name: [] | [string]) => unknown,",
    "  __shortIdentifier?: string,",
    "): Promise<SafeString> {",
    "  void context; void localAssigns;",
    "  const __view = context;",
    '  context = Object.create(__view, { yield: { value: (...name: [] | [string]) => (name.length > 0 ? __block!(...name) : __block !== undefined ? __block() : Reflect.get(__view, "yield")) } });',
    "  const _ob = context.outputBuffer;",
  );
  for (const line of destructureLines(locals)) header.push(line);
  if (scope !== undefined) {
    const declared = new Set([...locals.map((l) => l.name), BLOCK_MARK, CONTEXT]);
    const scopes =
      ast.localsSignature === null ? "[localAssigns, this, TopLevel]" : "[this, TopLevel]";
    header.push(...scopeLines(body, declared, scopes, (key) => `Scope<${key}>`, header));
  }
  if (scope?.preamble !== undefined) header[header.length - 1] += ` ${scope.preamble}`;
  const footer = [
    ...(scope?.postamble === undefined ? [] : [`  ${scope.postamble}`]),
    "  return _ob;",
    "}",
    "",
  ];

  const ts = [...header, ...body, ...footer].join("\n");
  const headerLineCount = header.join("\n").split("\n").length;
  const bodyLineCount = body.length === 0 ? 0 : body.join("\n").split("\n").length;
  const footerLineCount = footer.join("\n").split("\n").length;
  const deltas: LineDelta[] = [
    { insertedAtLine: -1, lineCount: headerLineCount },
    { insertedAtLine: headerLineCount + bodyLineCount - 1, lineCount: footerLineCount },
  ];
  const mappings: LineMapping[] = [];
  let genLine = headerLineCount;
  for (const [code, node, source, written] of emitted) {
    mappings.push(...lineMappings(genLine, code, node, source, written));
    genLine += code.split("\n").length;
  }
  return { ts, deltas, mappings };
}

function scopeLines(
  body: readonly string[],
  declared: ReadonlySet<string>,
  scopes: string,
  type: (key: string) => string,
  imports: string[],
): string[] {
  const free = freeIdentifiers(body).filter((name) => !declared.has(name));
  for (const [name, line] of Object.entries(INJECTED)) {
    if (!free.includes(name)) continue;
    free.splice(free.indexOf(name), 1);
    imports.unshift(line);
  }
  if (free.length === 0) return [];
  imports.unshift(
    'import { hashAref as __hashAref, keys as __keys } from "@blazetrails/ruby-compat";',
  );
  return [
    "  const __own: Record<string, unknown> = Object.create(null);",
    `  const __lookup = (() => { const __scopes = [...${scopes}, __own, globalThis] as object[]; const __plain = Object.getPrototypeOf(localAssigns) === Object.prototype; const __bound = new Map<string, [unknown, unknown]>(); const __lookup = (name: string, guarded = false): any => { for (let i = 0; i < __scopes.length; i++) { const scope = __scopes[i]; if (name === "Date" && scope === TopLevel) continue; if (scope === localAssigns ? (__plain ? Object.hasOwn(localAssigns, name) : __keys(localAssigns).includes(name)) : name in scope) { const value: unknown = scope === localAssigns ? (__plain ? (localAssigns as Record<string, unknown>)[name] : __hashAref(localAssigns, name)) : Reflect.get(scope, name); if (scope !== this || typeof value !== "function") return value; const hit = __bound.get(name); if (hit !== undefined && hit[0] === value) return hit[1]; const bound: unknown = value.bind(this); __bound.set(name, [value, bound]); return bound; } } if (guarded) return undefined; const error = new ReferenceError(name + " is not defined"); (Error as { captureStackTrace?: (target: object, frame: unknown) => void }).captureStackTrace?.(error, __lookup); throw error; }; return __lookup; })();`,
    `  const __assign = (name: string, value: unknown): any => { for (const scope of ${scopes} as object[]) if (name in scope) { Reflect.set(scope, name, value); return value; } __own[name] = value; return value; }; void __assign;`,
    "  const __sink: any = new Proxy({}, { set: (_target, name, value) => (__assign(name as string, value), true) }); void __sink;",
    ...free.map((name) => {
      const key = JSON.stringify(name);
      return `  let ${name} = __lookup(${key}, true) as ${type(key)};`;
    }),
  ];
}

export function virtualizeHandler(
  code: string,
  source: string,
  scope?: TseScope,
  typeImports: readonly string[] = [],
): VirtualizeTseResult {
  const body = code.split("\n").map((line) => `  ${line}`);
  const header = [
    "/* virtualized from a template handler's call output */",
    ...typeImports.map((specifier) => `import type {} from ${JSON.stringify(specifier)};`),
    'import { OutputBuffer, TopLevel } from "@blazetrails/actionview";',
  ];
  if (scope !== undefined) {
    header.push(
      'import type { ConstantTable } from "@blazetrails/actionview";',
      "type RenderContext = { render: (...args: any[]) => unknown };",
      ...scopeTypes(scope, scope.resolved === true),
    );
  }
  header.push(
    "export default async function render(",
    `  this: ${scope === undefined ? "any" : "Assigned"},`,
    "  context: any,",
    "  localAssigns: Record<string, unknown>,",
    "  _?: unknown,",
    "): Promise<any> {",
    "  const outputBuffer = context.outputBuffer; void outputBuffer; void OutputBuffer;",
  );
  const declared = new Set(["outputBuffer", "OutputBuffer", "_"]);
  const type = scope === undefined ? () => "any" : (key: string) => `Scope<${key}>`;
  header.push(...scopeLines(body, declared, "[localAssigns, this, TopLevel]", type, header));
  const ts = [...header, ...body, "}", ""].join("\n");
  const lastLine = Math.max(0, source.split("\n").length - 1);
  const mappings: LineMapping[] = body.map((_, i) => ({
    genLine: header.length + i,
    srcLine: Math.min(i, lastLine),
    genCol: 2,
    srcCol: 0,
  }));
  const firstLine = source.split("\n")[0];
  const firstCol =
    firstLine === ""
      ? -1
      : body[0].endsWith(firstLine)
        ? body[0].length - firstLine.length
        : body[0].endsWith(`${firstLine};`)
          ? body[0].length - firstLine.length - 1
          : -1;
  if (firstCol > 0)
    mappings.splice(1, 0, { genLine: header.length, srcLine: 0, genCol: firstCol, srcCol: 0 });
  return { ts, deltas: [{ insertedAtLine: -1, lineCount: header.length }], mappings };
}

function scopeTypes(scope: TseScope, localsKnown: boolean): string[] {
  return [
    `type View = ${scope.view};`,
    "type Helper<K extends string> = K extends keyof View ? Bare<View[K]> : undefined;",
    `type Assigns = ${scope.assigns ?? "{}"};`,
    "type Assigned = ([keyof Assigns & keyof View] extends [never] ? View : { [K in Exclude<keyof View, keyof Assigns>]: Bare<View[K]> }) & Assigns;",
    `type ObjectLocals = ${scope.locals ?? "{}"};`,
    "type Bare<F, Seen = unknown, Depth extends 1[] = []> = unknown extends ThisParameterType<F>",
    "  ? F",
    "  : F extends (this: infer T, ...args: infer A) => infer R",
    "    ? Seen extends F",
    '      ? unknown : Depth["length"] extends 20 ? unknown',
    "      : Bare<Seen & F, Seen & ((this: T, ...args: A) => R), [...Depth, 1]> & ((...args: A) => R)",
    "    : F;",
    "type Scope<K extends string> = K extends keyof ObjectLocals",
    "  ? ObjectLocals[K]",
    '  : K extends "render"',
    '    ? RenderContext["render"]',
    "  : K extends keyof Assigns",
    "    ? Bare<Assigns[K]>",
    "  : K extends keyof View",
    "    ? Bare<View[K]>",
    '    : K extends "Date"',
    '      ? (typeof globalThis)["Date"]',
    "    : K extends keyof typeof TopLevel",
    "      ? NonNullable<(typeof TopLevel)[K]>",
    "    : K extends keyof ConstantTable",
    "      ? ConstantTable[K]",
    "    : K extends keyof typeof globalThis",
    `      ? ${localsKnown ? "" : "K extends Uncapitalize<K> ? any : "}(typeof globalThis)[K]`,
    `      : ${localsKnown ? "never" : "any"};`,
  ];
}

export function shimScope(shim: string): TseScope | undefined {
  const view = /^type View = (.*);$/mu.exec(shim)?.[1];
  if (view === undefined) return undefined;
  return {
    view,
    assigns: /^type Assigns = (.*);$/mu.exec(shim)?.[1],
    locals: /^type ObjectLocals = (.*);$/mu.exec(shim)?.[1],
    resolved: /^ {6}: never;$/mu.test(shim),
  };
}

const INJECTED: Record<string, string> = {
  htmlSafe: 'import { htmlSafe } from "@blazetrails/activesupport";',
  Tryable: 'import { Tryable } from "@blazetrails/activesupport";',
  RubyCompat: 'import * as RubyCompat from "@blazetrails/ruby-compat";',
  ArgumentError: 'import { ArgumentError } from "@blazetrails/ruby-compat";',
};

const UNDECLARABLE = new Set([
  "undefined",
  "NaN",
  "Infinity",
  "globalThis",
  "Object",
  "Reflect",
  "Symbol",
  "TopLevel",
  "arguments",
  "eval",
  "context",
  "_ob",
  "__block",
  "localAssigns",
  "__view",
  "__shortIdentifier",
  "__lookup",
  "__assign",
  "__own",
  "__sink",
]);

export function freeIdentifiers(body: readonly string[]): string[] {
  const sf = ts.createSourceFile(
    "body.ts",
    `async function __tse() {\n${body.join("\n")}\n}`,
    ts.ScriptTarget.ESNext,
    true,
  );
  const fn = sf.statements[0] as ts.FunctionDeclaration;
  const names = new Set<string>();
  const visit = (node: ts.Node, bound: ReadonlySet<string>): void => {
    if (ts.isTypeNode(node)) return;
    if (ts.isIdentifier(node) && isReference(node) && !UNDECLARABLE.has(node.text)) {
      if (!bound.has(node.text)) {
        names.add(node.text);
      }
    }
    const inner = scopeBindings(node);
    const next = inner.size === 0 ? bound : new Set([...bound, ...inner]);
    ts.forEachChild(node, (child) => visit(child, next));
  };
  visit(fn, new Set());
  return [...names].sort();
}

function scopeBindings(node: ts.Node): Set<string> {
  const bound = new Set<string>();
  const add = (name: ts.BindingName): void => {
    if (ts.isIdentifier(name)) bound.add(name.text);
    else for (const el of name.elements) if (!ts.isOmittedExpression(el)) add(el.name);
  };
  if (ts.isFunctionLike(node)) {
    for (const param of node.parameters) add(param.name);
    if ((ts.isFunctionExpression(node) || ts.isClassExpression(node)) && node.name) {
      bound.add(node.name.text);
    }
    const body = (node as { body?: ts.Node }).body;
    if (body !== undefined) for (const name of hoistedVars(body)) bound.add(name);
  }
  if (ts.isClassExpression(node) && node.name) bound.add(node.name.text);
  if (ts.isCatchClause(node) && node.variableDeclaration) add(node.variableDeclaration.name);
  if (ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node)) {
    const init = node.initializer;
    if (init && ts.isVariableDeclarationList(init))
      for (const decl of init.declarations) add(decl.name);
  }
  if (ts.isBlock(node) || ts.isCaseBlock(node)) {
    const statements = ts.isCaseBlock(node)
      ? node.clauses.flatMap((clause) => [...clause.statements])
      : node.statements;
    for (const stmt of statements) {
      if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) add(decl.name);
      } else if ((ts.isFunctionDeclaration(stmt) || ts.isClassDeclaration(stmt)) && stmt.name) {
        bound.add(stmt.name.text);
      }
    }
  }
  return bound;
}

function hoistedVars(body: ts.Node): Set<string> {
  const names = new Set<string>();
  const add = (name: ts.BindingName): void => {
    if (ts.isIdentifier(name)) names.add(name.text);
    else for (const el of name.elements) if (!ts.isOmittedExpression(el)) add(el.name);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) || ts.isClassLike(node)) return;
    if (
      ts.isVariableDeclarationList(node) &&
      (node.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const | ts.NodeFlags.Using)) === 0
    ) {
      for (const decl of node.declarations) add(decl.name);
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(body, visit);
  return names;
}

function isReference(node: ts.Identifier, parent: ts.Node = node.parent): boolean {
  const p = parent as ts.Node & {
    name?: ts.Node;
    propertyName?: ts.Node;
    label?: ts.Node;
  };
  if (ts.isShorthandPropertyAssignment(p)) return true;
  return p.name !== node && p.propertyName !== node && p.label !== node;
}

const COMPOUND: Partial<Record<ts.SyntaxKind, ts.BinaryOperator>> = {
  [ts.SyntaxKind.PlusEqualsToken]: ts.SyntaxKind.PlusToken,
  [ts.SyntaxKind.MinusEqualsToken]: ts.SyntaxKind.MinusToken,
  [ts.SyntaxKind.AsteriskEqualsToken]: ts.SyntaxKind.AsteriskToken,
  [ts.SyntaxKind.AsteriskAsteriskEqualsToken]: ts.SyntaxKind.AsteriskAsteriskToken,
  [ts.SyntaxKind.SlashEqualsToken]: ts.SyntaxKind.SlashToken,
  [ts.SyntaxKind.PercentEqualsToken]: ts.SyntaxKind.PercentToken,
  [ts.SyntaxKind.LessThanLessThanEqualsToken]: ts.SyntaxKind.LessThanLessThanToken,
  [ts.SyntaxKind.GreaterThanGreaterThanEqualsToken]: ts.SyntaxKind.GreaterThanGreaterThanToken,
  [ts.SyntaxKind.GreaterThanGreaterThanGreaterThanEqualsToken]:
    ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken,
  [ts.SyntaxKind.AmpersandEqualsToken]: ts.SyntaxKind.AmpersandToken,
  [ts.SyntaxKind.BarEqualsToken]: ts.SyntaxKind.BarToken,
  [ts.SyntaxKind.CaretEqualsToken]: ts.SyntaxKind.CaretToken,
  [ts.SyntaxKind.AmpersandAmpersandEqualsToken]: ts.SyntaxKind.AmpersandAmpersandToken,
  [ts.SyntaxKind.BarBarEqualsToken]: ts.SyntaxKind.BarBarToken,
  [ts.SyntaxKind.QuestionQuestionEqualsToken]: ts.SyntaxKind.QuestionQuestionToken,
};

const SHORT_CIRCUIT = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
]);

export const tseLookupTransformer: ts.TransformerFactory<ts.SourceFile> = (context) => {
  const f = context.factory;
  const lookup = (name: string, guarded = false): ts.Expression =>
    f.createCallExpression(f.createIdentifier("__lookup"), undefined, [
      f.createStringLiteral(name),
      ...(guarded ? [f.createTrue()] : []),
    ]);
  const sink = (name: string): ts.Expression =>
    f.createPropertyAccessExpression(f.createIdentifier("__sink"), name);
  const assign = (name: string, value: ts.Expression): ts.Expression =>
    f.createCallExpression(f.createIdentifier("__assign"), undefined, [
      f.createStringLiteral(name),
      value,
    ]);
  return (sf) => {
    const rewrite = (fn: ts.FunctionLikeDeclaration & { body: ts.Block }): ts.Block => {
      const names = new Set<string>();
      const statements = fn.body.statements.filter((stmt) => {
        if (!ts.isVariableStatement(stmt)) return true;
        for (const decl of stmt.declarationList.declarations) {
          let init = decl.initializer;
          while (init && ts.isAsExpression(init)) init = init.expression;
          if (
            init &&
            ts.isCallExpression(init) &&
            ts.isIdentifier(init.expression) &&
            init.expression.text === "__lookup" &&
            ts.isIdentifier(decl.name)
          ) {
            names.add(decl.name.text);
            return false;
          }
        }
        return true;
      });
      const visit = (node: ts.Node, parent: ts.Node, bound: ReadonlySet<string>): ts.Node => {
        const free = (name: ts.Node): name is ts.Identifier =>
          ts.isIdentifier(name) && names.has(name.text) && !bound.has(name.text);
        const child = (n: ts.Expression): ts.Expression => visit(n, node, bound) as ts.Expression;
        if (ts.isTypeOfExpression(node) && free(unparenthesized(node.expression))) {
          const name = (unparenthesized(node.expression) as ts.Identifier).text;
          return f.updateTypeOfExpression(node, lookup(name, true));
        }
        if (ts.isShorthandPropertyAssignment(node) && free(node.name)) {
          return f.createPropertyAssignment(node.name.text, lookup(node.name.text));
        }
        const pattern = (target: ts.Expression): ts.Expression => {
          if (free(target)) return sink(target.text);
          if (ts.isArrayLiteralExpression(target)) {
            return f.updateArrayLiteralExpression(
              target,
              target.elements.map((el) =>
                ts.isSpreadElement(el)
                  ? f.updateSpreadElement(el, pattern(el.expression))
                  : pattern(el),
              ),
            );
          }
          if (ts.isObjectLiteralExpression(target)) {
            return f.updateObjectLiteralExpression(
              target,
              target.properties.map((p) => {
                if (ts.isShorthandPropertyAssignment(p) && free(p.name)) {
                  const value = p.objectAssignmentInitializer
                    ? f.createAssignment(sink(p.name.text), child(p.objectAssignmentInitializer))
                    : sink(p.name.text);
                  return f.createPropertyAssignment(p.name.text, value);
                }
                if (ts.isPropertyAssignment(p)) {
                  return f.updatePropertyAssignment(p, p.name, pattern(p.initializer));
                }
                if (ts.isSpreadAssignment(p)) {
                  return f.updateSpreadAssignment(p, pattern(p.expression));
                }
                return visit(p, target, bound) as ts.ObjectLiteralElementLike;
              }),
            );
          }
          if (
            ts.isBinaryExpression(target) &&
            target.operatorToken.kind === ts.SyntaxKind.EqualsToken
          ) {
            return f.updateBinaryExpression(
              target,
              pattern(target.left),
              target.operatorToken,
              child(target.right),
            );
          }
          return child(target);
        };
        if (
          (ts.isForOfStatement(node) || ts.isForInStatement(node)) &&
          !ts.isVariableDeclarationList(node.initializer)
        ) {
          const initializer = pattern(node.initializer);
          const expression = child(node.expression);
          const statement = visit(node.statement, node, bound) as ts.Statement;
          return ts.isForOfStatement(node)
            ? f.updateForOfStatement(node, node.awaitModifier, initializer, expression, statement)
            : f.updateForInStatement(node, initializer, expression, statement);
        }
        if (
          ts.isBinaryExpression(node) &&
          node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
          (ts.isArrayLiteralExpression(node.left) || ts.isObjectLiteralExpression(node.left))
        ) {
          return f.updateBinaryExpression(
            node,
            pattern(node.left),
            node.operatorToken,
            child(node.right),
          );
        }
        if (ts.isBinaryExpression(node) && free(node.left)) {
          const name = node.left.text;
          const kind = node.operatorToken.kind;
          if (kind === ts.SyntaxKind.EqualsToken) {
            return ts.setTextRange(assign(name, child(node.right)), node);
          }
          const op = COMPOUND[kind];
          if (op !== undefined) {
            const value = SHORT_CIRCUIT.has(op)
              ? f.createBinaryExpression(lookup(name), op, assign(name, child(node.right)))
              : assign(name, f.createBinaryExpression(lookup(name), op, child(node.right)));
            return ts.setTextRange(f.createParenthesizedExpression(value), node);
          }
        }
        if (
          (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
          (node.operator === ts.SyntaxKind.PlusPlusToken ||
            node.operator === ts.SyntaxKind.MinusMinusToken) &&
          free(node.operand)
        ) {
          const name = node.operand.text;
          const plus = node.operator === ts.SyntaxKind.PlusPlusToken;
          const step = (value: ts.Expression, up: boolean): ts.Expression =>
            f.createBinaryExpression(
              value,
              up ? ts.SyntaxKind.PlusToken : ts.SyntaxKind.MinusToken,
              f.createNumericLiteral(1),
            );
          const updated = assign(name, step(f.createPrefixPlus(lookup(name)), plus));
          return f.createParenthesizedExpression(
            ts.isPrefixUnaryExpression(node) ? updated : step(updated, !plus),
          );
        }
        if (free(node) && isReference(node, parent)) {
          return ts.setTextRange(lookup(node.text), node);
        }
        if (ts.isTypeNode(node)) return node;
        const inner = scopeBindings(node);
        const next = inner.size === 0 ? bound : new Set([...bound, ...inner]);
        const visited = ts.visitEachChild(node, (c) => visit(c, node, next), context);
        return ts.isBlock(visited) ? withHandler(visited) : visited;
      };
      const top = new Set(
        [...scopeBindings(fn), ...scopeBindings(fn.body)].filter((n) => !names.has(n)),
      );
      return f.updateBlock(
        fn.body,
        trimHeader(statements.map((stmt) => visit(stmt, fn.body, top) as ts.Statement)),
      );
    };
    const withHandler = (block: ts.Block): ts.Block => {
      const at = block.statements.findIndex((stmt) => handlerMark(stmt) !== undefined);
      if (at === -1) return block;
      const handler = block.statements[at] as ts.Block;
      const tryBlock = f.createBlock(block.statements.slice(at + 1), true);
      const statements = handler.statements.slice(1);
      const error = f.createIdentifier("_tseE");
      const tried =
        handlerMark(handler) === FINALLY_MARK
          ? f.createTryStatement(tryBlock, undefined, f.createBlock(statements))
          : f.createTryStatement(
              tryBlock,
              f.createCatchClause(
                f.createVariableDeclaration(error),
                f.createBlock([...statements, f.createThrowStatement(error)]),
              ),
              undefined,
            );
      return f.updateBlock(block, [...block.statements.slice(0, at), tried]);
    };
    const visitTop = (node: ts.Node): ts.Node => {
      if (ts.isFunctionDeclaration(node) && node.name?.text === "render" && node.body) {
        return f.updateFunctionDeclaration(
          node,
          node.modifiers,
          node.asteriskToken,
          node.name,
          node.typeParameters,
          node.parameters,
          node.type,
          rewrite(node as ts.FunctionDeclaration & { body: ts.Block }),
        );
      }
      return node;
    };
    return ts.visitEachChild(sf, visitTop, context);
  };
};

/** @perf 18% — PERMANENT */
function trimHeader(statements: ts.Statement[]): ts.Statement[] {
  const kept = [...statements];
  const trim = (at: number, length: number, name: string): void => {
    if (!kept.slice(at + length).some((stmt) => mentions(stmt, name))) kept.splice(at, length);
  };
  const own = kept.findIndex((stmt) => declares(stmt, "__own"));
  if (own !== -1 && declares(kept[own + 1], "__lookup") && declares(kept[own + 2], "__assign")) {
    const assign = own + 2;
    const length = isVoid(kept[assign + 1], "__assign") ? 2 : 1;
    const sink = assign + length;
    if (declares(kept[sink], "__sink")) {
      trim(sink, isVoid(kept[sink + 1], "__sink") ? 2 : 1, "__sink");
      trim(assign, length, "__assign");
    }
  }
  const view = kept.findIndex((stmt) => declares(stmt, "__view"));
  if (view !== -1 && declares(kept[view + 2], "_ob")) {
    const [context] = kept.splice(view + 1, 1);
    if (kept.slice(view + 2).some((stmt) => mentions(stmt, "context"))) {
      kept.splice(view + 1, 0, context);
    }
  }
  return kept;
}

function declares(stmt: ts.Statement | undefined, name: string): boolean {
  if (stmt === undefined || !ts.isVariableStatement(stmt)) return false;
  const [decl] = stmt.declarationList.declarations;
  return ts.isIdentifier(decl.name) && decl.name.text === name;
}

function isVoid(stmt: ts.Statement | undefined, name: string): boolean {
  return (
    stmt !== undefined &&
    ts.isExpressionStatement(stmt) &&
    ts.isVoidExpression(stmt.expression) &&
    ts.isIdentifier(stmt.expression.expression) &&
    stmt.expression.expression.text === name
  );
}

function handlerMark(stmt: ts.Statement): string | undefined {
  const first = ts.isBlock(stmt) ? stmt.statements[0] : undefined;
  if (first === undefined || !ts.isExpressionStatement(first)) return undefined;
  const mark = ts.isVoidExpression(first.expression) ? first.expression.expression : undefined;
  if (mark === undefined || !ts.isStringLiteral(mark)) return undefined;
  return mark.text === FINALLY_MARK || mark.text === CATCH_MARK ? mark.text : undefined;
}

function mentions(node: ts.Node, name: string): boolean {
  if (ts.isIdentifier(node)) return node.text === name || node.text === "eval";
  return ts.forEachChild(node, (child) => mentions(child, name)) ?? false;
}

function unparenthesized(node: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(node)) node = node.expression;
  return node;
}

export function transpileTse(source: string): { outputText: string; sourceMapText: string } {
  const { outputText, sourceMapText, diagnostics } = ts.transpileModule(source, {
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      isolatedModules: true,
      sourceMap: true,
    },
    transformers: { before: [tseLookupTransformer] },
  });
  if (diagnostics && diagnostics.length > 0) {
    throw new SyntaxError(ts.flattenDiagnosticMessageText(diagnostics[0].messageText, "\n"));
  }
  return { outputText, sourceMapText: sourceMapText! };
}

export function chainLineMappings(
  jsMappings: readonly LineMapping[],
  tsMappings: readonly LineMapping[],
): LineMapping[] {
  const byLine = new Map<number, LineMapping[]>();
  for (const m of tsMappings) {
    byLine.set(m.genLine, [...(byLine.get(m.genLine) ?? []), m]);
  }
  const mappings: LineMapping[] = [];
  for (const m of jsMappings) {
    const line = byLine.get(m.srcLine);
    if (line === undefined) continue;
    const t = line.filter((c) => (c.genCol ?? 0) <= (m.srcCol ?? 0)).at(-1) ?? line[0];
    const srcCol = (t.srcCol ?? 0) + Math.max(0, (m.srcCol ?? 0) - (t.genCol ?? 0));
    mappings.push({ genLine: m.genLine, genCol: m.genCol, srcLine: t.srcLine, srcCol });
  }
  return mappings;
}

const FUNCTION_HEADER_LINES = new Function("exports", "require", "/*body*/")
  .toString()
  .split("/*body*/")[0]
  .split("\n").length;

export function templateStack(
  stack: string,
  url: string,
  mappings: readonly LineMapping[],
  identifier: string,
  headerLines = FUNCTION_HEADER_LINES,
): string {
  const frames = new RegExp(`${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:(\\d+)(:\\d+)?`, "gu");
  return stack.replace(frames, (whole, line: string, column: string | undefined) => {
    const jsLine = Number(line) - headerLines;
    const jsColumn = Number(column?.slice(1) ?? 1) - 1;
    const m = mappings.filter((c) => c.genLine === jsLine && (c.genCol ?? 0) <= jsColumn).at(-1);
    if (m === undefined) return whole;
    const tseColumn = (m.srcCol ?? 0) + jsColumn - (m.genCol ?? 0);
    return `${identifier}:${m.srcLine + 1}:${tseColumn + 1}`;
  });
}
