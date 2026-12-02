import type ts from "typescript-5";
import { remapLine, type LineDelta, type TscPlugin } from "@blazetrails/tsc-core";
import { createArModelsPlugin } from "./tsc-wrapper/ar-models-plugin.js";
import { parseSchemaTs } from "./tsc-wrapper/schema-ts-parser.js";
import { withTypeScript } from "./type-virtualization/ts-ast.js";
import type { SchemaColumnValue } from "./type-virtualization/synthesize.js";

interface PluginCreateInfo {
  languageService: ts.LanguageService;
  languageServiceHost: ts.LanguageServiceHost;
  project: {
    getCurrentDirectory(): string;
    projectService?: { logger?: { info(message: string): void } };
  };
  config: { schema?: string };
}

type Columns = Record<string, Record<string, SchemaColumnValue>>;
type Extends = readonly (readonly [name: string, parent: string])[];
type AppModelsPlugin = TscPlugin & { models: ReadonlySet<string> };

const SCRIPT = /\.[cm]?tsx?$/u;

function isSource(p: string): boolean {
  return SCRIPT.test(p) && !p.endsWith(".d.ts") && !p.includes("/node_modules/");
}

const ACTIVE_RECORD = /^@blazetrails\/activerecord(?:\/|$)/u;
const ACTIVE_RECORD_BASE = "@blazetrails/activerecord#Base";

function classesExtending(typescript: typeof ts, fileName: string, text: string): Extends {
  const sf = typescript.createSourceFile(fileName, text, typescript.ScriptTarget.Latest, false);
  const imported = new Map<string, string>();
  const namespaces = new Set<string>();
  const framework = new Set<string>();
  const out: [string, string][] = [];
  for (const statement of sf.statements) {
    if (
      typescript.isImportDeclaration(statement) &&
      typescript.isStringLiteral(statement.moduleSpecifier)
    ) {
      const specifier = statement.moduleSpecifier.text;
      const activeRecord = ACTIVE_RECORD.test(specifier);
      const bindings = statement.importClause?.namedBindings;
      if (bindings !== undefined && typescript.isNamedImports(bindings)) {
        for (const el of bindings.elements) {
          const original = (el.propertyName ?? el.name).text;
          if (activeRecord && original === "Base") imported.set(el.name.text, ACTIVE_RECORD_BASE);
          else if (activeRecord && original === "ActiveRecord") namespaces.add(el.name.text);
          else if (specifier.startsWith("@blazetrails/")) framework.add(el.name.text);
          else imported.set(el.name.text, original);
        }
      } else if (bindings !== undefined) {
        (activeRecord ? namespaces : framework).add(bindings.name.text);
      }
    }
    if (!typescript.isClassDeclaration(statement) || statement.name === undefined) continue;
    for (const clause of statement.heritageClauses ?? []) {
      if (clause.token !== typescript.SyntaxKind.ExtendsKeyword) continue;
      const expr = clause.types[0]?.expression;
      let parent: string | undefined;
      if (expr !== undefined && typescript.isIdentifier(expr)) {
        if (!framework.has(expr.text)) parent = imported.get(expr.text) ?? expr.text;
      } else if (expr !== undefined && typescript.isPropertyAccessExpression(expr)) {
        const receiver = typescript.isIdentifier(expr.expression) ? expr.expression.text : "";
        if (namespaces.has(receiver)) {
          if (expr.name.text === "Base") parent = ACTIVE_RECORD_BASE;
        } else if (!framework.has(receiver)) parent = expr.name.text;
      }
      if (parent !== undefined) out.push([statement.name.text, parent]);
    }
  }
  return out;
}

interface Virtualized {
  source: string;
  text: string;
  deltas: readonly LineDelta[];
}

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
  return starts;
}

function toPosition(text: string, line: number, character: number): number {
  const starts = lineStarts(text);
  const start = starts[Math.min(line, starts.length - 1)];
  const end = line + 1 < starts.length ? starts[line + 1] - 1 : text.length;
  return Math.min(start + character, end);
}

function toLineAndCharacter(text: string, pos: number): [line: number, character: number] {
  const starts = lineStarts(text);
  let line = 0;
  while (line + 1 < starts.length && starts[line + 1] <= pos) line++;
  return [line, pos - starts[line]];
}

function toSource(v: Virtualized, pos: number): number {
  let [line, character] = toLineAndCharacter(v.text, pos);
  let sourceLine = remapLine(line, v.deltas);
  while (sourceLine === null && line > 0) {
    sourceLine = remapLine(--line, v.deltas);
    character = 0;
  }
  return toPosition(v.source, sourceLine ?? 0, character);
}

function isInserted(v: Virtualized, pos: number): boolean {
  return remapLine(toLineAndCharacter(v.text, pos)[0], v.deltas) === null;
}

function toVirtual(v: Virtualized, pos: number): number {
  const [line, character] = toLineAndCharacter(v.source, pos);
  let virtualLine = line;
  for (const d of v.deltas) if (virtualLine > d.insertedAtLine) virtualLine += d.lineCount;
  return toPosition(v.text, virtualLine, character);
}

interface Caches {
  extends: Map<string, { text: string; classes: Extends }>;
  schema?: { path: string; text: string; columns: Columns };
}

/** @noRailsEquivalent PERMANENT */
export function appModelsPlugin(
  typescript: typeof ts,
  files: ReadonlyMap<string, string>,
  schema?: { path: string; text: string },
  caches: Caches = { extends: new Map() },
): AppModelsPlugin {
  for (const p of caches.extends.keys()) if (!files.has(p)) caches.extends.delete(p);
  const classes: (readonly [name: string, parent: string, path: string])[] = [];
  for (const p of [...files.keys()].sort()) {
    if (!isSource(p)) continue;
    const text = files.get(p)!;
    let cached = caches.extends.get(p);
    if (cached?.text !== text) {
      cached = { text, classes: classesExtending(typescript, p, text) };
      caches.extends.set(p, cached);
    }
    for (const [name, parent] of cached.classes) classes.push([name, parent, p]);
  }
  const names = new Set([ACTIVE_RECORD_BASE]);
  const registry = new Map<string, string>();
  const models = new Set<string>();
  const pending = new Set(classes);
  for (let grew = true; grew; ) {
    grew = false;
    for (const entry of pending) {
      const [name, parent, p] = entry;
      if (!names.has(parent)) continue;
      pending.delete(entry);
      names.add(name);
      models.add(p);
      if (!registry.has(name)) registry.set(name, p);
      grew = true;
    }
  }
  if (
    schema !== undefined &&
    (caches.schema?.path !== schema.path || caches.schema.text !== schema.text)
  ) {
    caches.schema = {
      ...schema,
      columns: withTypeScript(typescript, () => parseSchemaTs(schema.text, schema.path)),
    };
  }
  const plugin = createArModelsPlugin({
    baseNames: [...names].map((name) => (name === ACTIVE_RECORD_BASE ? "Base" : name)),
    modelRegistry: registry,
    schemaColumnsByTable: schema === undefined ? {} : caches.schema!.columns,
  });
  return {
    ...plugin,
    models,
    virtualize(filePath, source) {
      if (!models.has(filePath)) return null;
      return withTypeScript(typescript, () => plugin.virtualize(filePath, source));
    },
  };
}

/** @noRailsEquivalent PERMANENT */
export function init(modules: { typescript: typeof ts }): {
  create(info: PluginCreateInfo): ts.LanguageService;
} {
  const tsLib = modules.typescript;

  return {
    create(info) {
      const cwd = info.project.getCurrentDirectory().replace(/\/$/u, "");
      const schemaPath = `${cwd}/${info.config.schema ?? "db/schema.ts"}`;
      const host = info.languageServiceHost;
      const origGetSnapshot = host.getScriptSnapshot.bind(host);
      const origReadFile = host.readFile?.bind(host);
      const origGetVersion = host.getScriptVersion.bind(host);
      const log = (message: string): void =>
        info.project.projectService?.logger?.info(`[activerecord-cli/ts-plugin] ${message}`);
      const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

      const textOf = (p: string): string | undefined => {
        const snap = origGetSnapshot(p);
        return snap !== undefined ? snap.getText(0, snap.getLength()) : origReadFile?.(p);
      };

      const inputsKey = (): string =>
        [...host.getScriptFileNames(), schemaPath]
          .filter((f) => isSource(f))
          .map((f) => `${f}@${origGetVersion(f)}`)
          .join("\0");

      const caches: Caches = { extends: new Map() };
      const origGetProjectVersion = host.getProjectVersion?.bind(host);
      if (origGetProjectVersion) {
        host.getProjectVersion = () => `${origGetProjectVersion()}+models`;
      }
      let current: { key: string; plugin: AppModelsPlugin | null; version: string } | undefined;
      const pluginFor = (): { plugin: AppModelsPlugin | null; version: string } => {
        const key = origGetProjectVersion?.() ?? inputsKey();
        if (current?.key === key) return current;
        const files = new Map<string, string>();
        for (const f of host.getScriptFileNames()) {
          if (isSource(f)) files.set(f, textOf(f) ?? "");
        }
        const schemaText = textOf(schemaPath);
        let plugin: AppModelsPlugin | null;
        try {
          plugin = appModelsPlugin(
            tsLib,
            files,
            schemaText === undefined ? undefined : { path: schemaPath, text: schemaText },
            caches,
          );
        } catch (err) {
          log(`could not read ${schemaPath}: ${message(err)}`);
          plugin = null;
        }
        const version = `${origGetVersion(schemaPath)}:${[...(plugin?.models ?? [])].join(",")}`;
        current = { key, plugin, version };
        return current;
      };

      const virtualized = new Map<string, Virtualized>();
      const virtualize = (p: string, text: string): string => {
        virtualized.delete(p);
        if (!isSource(p)) return text;
        const { plugin } = pluginFor();
        if (plugin === null || !plugin.models.has(p)) return text;
        try {
          const output = plugin.virtualize(p, text);
          if (output === null) return text;
          virtualized.set(p, { source: text, text: output.ts, deltas: output.deltas ?? [] });
          return output.ts;
        } catch (err) {
          log(`could not read model ${p}: ${message(err)}`);
          return text;
        }
      };

      host.getScriptVersion = (p) => {
        const version = origGetVersion(p);
        if (!isSource(p)) return version;
        const { plugin, version: inputs } = pluginFor();
        return plugin?.models.has(p) ? `${version}+${inputs}` : version;
      };
      host.getScriptSnapshot = (p) => {
        const snap = origGetSnapshot(p);
        if (snap === undefined) return snap;
        const text = snap.getText(0, snap.getLength());
        const out = virtualize(p, text);
        return out === text ? snap : tsLib.ScriptSnapshot.fromString(out);
      };
      if (origReadFile) {
        host.readFile = (p, enc) => {
          const text = origReadFile(p, enc);
          return text === undefined ? text : virtualize(p, text);
        };
      }

      return remappedLanguageService(info.languageService, (p) => {
        const v = virtualized.get(p);
        return v === undefined || v.deltas.length === 0 ? undefined : v;
      });
    },
  };
}

function remappedLanguageService(
  service: ts.LanguageService,
  entry: (fileName: string) => Virtualized | undefined,
): ts.LanguageService {
  const forward = (fileName: string, pos: number): number => {
    const v = entry(fileName);
    return v === undefined ? pos : toVirtual(v, pos);
  };
  const span = (fileName: string, textSpan: ts.TextSpan): ts.TextSpan => {
    const v = entry(fileName);
    if (v === undefined) return textSpan;
    const start = toSource(v, textSpan.start);
    const end = toSource(v, textSpan.start + textSpan.length);
    return { start, length: Math.max(0, end - start) };
  };
  const located = <T extends ts.DocumentSpan>(d: T): T => ({
    ...d,
    textSpan: span(d.fileName, d.textSpan),
    ...(d.contextSpan && { contextSpan: span(d.fileName, d.contextSpan) }),
    ...(d.originalFileName !== undefined &&
      d.originalTextSpan && { originalTextSpan: span(d.originalFileName, d.originalTextSpan) }),
    ...(d.originalFileName !== undefined &&
      d.originalContextSpan && {
        originalContextSpan: span(d.originalFileName, d.originalContextSpan),
      }),
  });
  const locatedAll = <T extends ts.DocumentSpan>(defs: readonly T[] | undefined) =>
    defs?.map(located);
  const diagnostic = <D extends ts.Diagnostic | ts.DiagnosticRelatedInformation>(d: D): D => {
    const fileName = d.file?.fileName;
    const related = (d as ts.Diagnostic).relatedInformation?.map(diagnostic);
    const out = related ? { ...d, relatedInformation: related } : d;
    if (fileName === undefined || d.start === undefined || entry(fileName) === undefined) {
      return out;
    }
    return { ...out, ...span(fileName, { start: d.start, length: d.length ?? 0 }) };
  };
  const dropped = (fileName: string, { start, length }: ts.TextSpan): boolean => {
    const v = entry(fileName);
    return v !== undefined && (isInserted(v, start) || isInserted(v, start + length));
  };
  const virtualSpan = (fileName: string, { start, length }: ts.TextSpan): ts.TextSpan => {
    const from = forward(fileName, start);
    return { start: from, length: forward(fileName, start + length) - from };
  };
  const range = (fileName: string, at: number | ts.TextRange): number | ts.TextRange =>
    typeof at === "number"
      ? forward(fileName, at)
      : { pos: forward(fileName, at.pos), end: forward(fileName, at.end) };
  const changes = (fileName: string, edits: readonly ts.TextChange[]): ts.TextChange[] =>
    edits
      .filter((e) => !dropped(fileName, e.span))
      .map((e) => ({ ...e, span: span(fileName, e.span) }));
  const fileChanges = (edits: readonly ts.FileTextChanges[]): ts.FileTextChanges[] =>
    edits.map((e) => ({ ...e, textChanges: changes(e.fileName, e.textChanges) }));
  const classifications = (fileName: string, found: ts.Classifications): ts.Classifications => {
    if (entry(fileName) === undefined) return found;
    const spans: number[] = [];
    for (let i = 0; i < found.spans.length; i += 3) {
      const textSpan = { start: found.spans[i], length: found.spans[i + 1] };
      if (dropped(fileName, textSpan)) continue;
      const mapped = span(fileName, textSpan);
      spans.push(mapped.start, mapped.length, found.spans[i + 2]);
    }
    return { ...found, spans };
  };
  const tree = (fileName: string, item: ts.NavigationTree): ts.NavigationTree => {
    const kept = item.spans.filter((s) => !dropped(fileName, s));
    const { nameSpan } = item;
    return {
      ...item,
      spans: (kept.length > 0 ? kept : item.spans).map((s) => span(fileName, s)),
      nameSpan: nameSpan && !dropped(fileName, nameSpan) ? span(fileName, nameSpan) : undefined,
      ...(item.childItems && {
        childItems: item.childItems
          .filter(
            (child) => child.spans.length === 0 || !child.spans.every((s) => dropped(fileName, s)),
          )
          .map((child) => tree(fileName, child)),
      }),
    };
  };
  const proxy: ts.LanguageService = Object.create(service) as ts.LanguageService;
  proxy.getFormattingEditsForRange = (fileName, start, end, options) =>
    changes(
      fileName,
      service.getFormattingEditsForRange(
        fileName,
        forward(fileName, start),
        forward(fileName, end),
        options,
      ),
    );
  proxy.getFormattingEditsForDocument = (fileName, options) =>
    changes(fileName, service.getFormattingEditsForDocument(fileName, options));
  proxy.getFormattingEditsAfterKeystroke = (fileName, position, ...rest) =>
    changes(
      fileName,
      service.getFormattingEditsAfterKeystroke(fileName, forward(fileName, position), ...rest),
    );
  proxy.getEncodedSemanticClassifications = (fileName, textSpan, ...rest) =>
    classifications(
      fileName,
      service.getEncodedSemanticClassifications(fileName, virtualSpan(fileName, textSpan), ...rest),
    );
  proxy.getEncodedSyntacticClassifications = (fileName, textSpan) =>
    classifications(
      fileName,
      service.getEncodedSyntacticClassifications(fileName, virtualSpan(fileName, textSpan)),
    );
  proxy.getNavigationTree = (fileName) => tree(fileName, service.getNavigationTree(fileName));
  proxy.getOutliningSpans = (fileName) =>
    service
      .getOutliningSpans(fileName)
      .filter((o) => !dropped(fileName, o.textSpan))
      .map((o) => ({
        ...o,
        textSpan: span(fileName, o.textSpan),
        hintSpan: span(fileName, o.hintSpan),
      }));
  proxy.getCodeFixesAtPosition = (fileName, start, end, ...rest) =>
    service
      .getCodeFixesAtPosition(fileName, forward(fileName, start), forward(fileName, end), ...rest)
      .map((fix) => ({ ...fix, changes: fileChanges(fix.changes) }));
  proxy.getCombinedCodeFix = (...args) => {
    const combined = service.getCombinedCodeFix(...args);
    return { ...combined, changes: fileChanges(combined.changes) };
  };
  proxy.getApplicableRefactors = (fileName, positionOrRange, ...rest) =>
    service.getApplicableRefactors(fileName, range(fileName, positionOrRange), ...rest);
  proxy.getEditsForRefactor = (fileName, formatOptions, positionOrRange, ...rest) => {
    const info = service.getEditsForRefactor(
      fileName,
      formatOptions,
      range(fileName, positionOrRange),
      ...rest,
    );
    if (info === undefined) return info;
    const renamed = info.renameFilename === undefined ? undefined : entry(info.renameFilename);
    return {
      ...info,
      edits: fileChanges(info.edits),
      ...(renamed !== undefined &&
        info.renameLocation !== undefined && {
          renameLocation: toSource(renamed, info.renameLocation),
        }),
    };
  };
  proxy.getSyntacticDiagnostics = (f) => service.getSyntacticDiagnostics(f).map(diagnostic);
  proxy.getSemanticDiagnostics = (f) => service.getSemanticDiagnostics(f).map(diagnostic);
  proxy.getSuggestionDiagnostics = (f) => service.getSuggestionDiagnostics(f).map(diagnostic);
  proxy.getQuickInfoAtPosition = (fileName, position, ...rest) => {
    const info = service.getQuickInfoAtPosition(fileName, forward(fileName, position), ...rest);
    return info && { ...info, textSpan: span(fileName, info.textSpan) };
  };
  proxy.getDefinitionAtPosition = (fileName, position, ...rest) =>
    locatedAll(service.getDefinitionAtPosition(fileName, forward(fileName, position), ...rest));
  proxy.getDefinitionAndBoundSpan = (fileName, position, ...rest) => {
    const result = service.getDefinitionAndBoundSpan(
      fileName,
      forward(fileName, position),
      ...rest,
    );
    return (
      result && {
        definitions: locatedAll(result.definitions),
        textSpan: span(fileName, result.textSpan),
      }
    );
  };
  proxy.getTypeDefinitionAtPosition = (fileName, position) =>
    locatedAll(service.getTypeDefinitionAtPosition(fileName, forward(fileName, position)));
  proxy.getImplementationAtPosition = (fileName, position) =>
    locatedAll(service.getImplementationAtPosition(fileName, forward(fileName, position)));
  proxy.getReferencesAtPosition = (fileName, position) =>
    locatedAll(service.getReferencesAtPosition(fileName, forward(fileName, position)));
  proxy.findReferences = (fileName, position) =>
    service.findReferences(fileName, forward(fileName, position))?.map((symbol) => ({
      definition: located(symbol.definition),
      references: symbol.references.map(located),
    }));
  proxy.findRenameLocations = (fileName: string, position: number, ...rest: never[]) =>
    locatedAll(
      (service.findRenameLocations as (...args: unknown[]) => readonly ts.RenameLocation[])(
        fileName,
        forward(fileName, position),
        ...rest,
      ),
    );
  proxy.getRenameInfo = (fileName, position, ...rest) => {
    const info = service.getRenameInfo(fileName, forward(fileName, position), ...rest);
    return info.canRename ? { ...info, triggerSpan: span(fileName, info.triggerSpan) } : info;
  };
  proxy.getDocumentHighlights = (fileName, position, filesToSearch) =>
    service
      .getDocumentHighlights(fileName, forward(fileName, position), filesToSearch)
      ?.map((h) => ({
        ...h,
        highlightSpans: h.highlightSpans.map((hs) => ({
          ...hs,
          textSpan: span(h.fileName, hs.textSpan),
        })),
      }));
  proxy.getSignatureHelpItems = (fileName, position, ...rest) => {
    const help = service.getSignatureHelpItems(fileName, forward(fileName, position), ...rest);
    return help && { ...help, applicableSpan: span(fileName, help.applicableSpan) };
  };
  proxy.getCompletionsAtPosition = (fileName, position, ...rest) => {
    const info = service.getCompletionsAtPosition(fileName, forward(fileName, position), ...rest);
    if (info === undefined || entry(fileName) === undefined) return info;
    return {
      ...info,
      ...(info.optionalReplacementSpan && {
        optionalReplacementSpan: span(fileName, info.optionalReplacementSpan),
      }),
      entries: info.entries.map((e) =>
        e.replacementSpan ? { ...e, replacementSpan: span(fileName, e.replacementSpan) } : e,
      ),
    };
  };
  proxy.getCompletionEntryDetails = (fileName, position, ...rest) =>
    service.getCompletionEntryDetails(fileName, forward(fileName, position), ...rest);
  return proxy;
}

export default init;
