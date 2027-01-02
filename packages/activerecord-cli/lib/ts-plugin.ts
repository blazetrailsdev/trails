import type ts from "typescript-5";
import { File } from "@blazetrails/ruby-compat/file";
import { remapLine, type LineDelta, type TscPlugin } from "@blazetrails/tsc-core";
import { createArModelsPlugin } from "./tsc-wrapper/ar-models-plugin.js";
import { withFixtureSets, type FixtureFile } from "./tsc-wrapper/fixture-sets-plugin.js";
import { registeredMacros } from "./tsc-wrapper/registered-macros.js";
import { parseSchemaTs } from "./tsc-wrapper/schema-ts-parser.js";
import { tsParser, withTypeScript } from "./type-virtualization/ts-ast.js";
import {
  CONSTANT_TABLE,
  readConstantTable,
  withRenamedModels,
  type ConstantTableRows,
} from "./type-virtualization/constant-table.js";
import { classKeyFile } from "./type-virtualization/transitive-extends-walker.js";
import {
  collectImportedBaseDescendants,
  type ModuleCache,
  type Paths,
  type Subpaths,
} from "./type-virtualization/import-extends-walker.js";
import {
  readUrlHelpersIncluded,
  ROUTES_AUGMENTATION,
  type UrlHelpersIncluded,
} from "./type-virtualization/url-helpers-included.js";
import type { MacroBlock } from "./type-virtualization/model-macros.js";
import type { SchemaColumnValue } from "./type-virtualization/synthesize.js";
import {
  callsMacro,
  declaresInherited,
  declaresInheritedColumns,
  inheritedDeclarations,
  declaringClasses,
  type InheritedDeclarations,
  type DeclaringClasses,
} from "./type-virtualization/inherited-declarations.js";
import { includesOf } from "./type-virtualization/included-calls.js";
import { readTimeZoneAwareAttributes } from "./type-virtualization/time-zone-aware-attributes.js";

interface PluginCreateInfo {
  languageService: ts.LanguageService;
  languageServiceHost: ts.LanguageServiceHost;
  project: {
    getCurrentDirectory(): string;
    markAsDirty?(): void;
    refreshDiagnostics?(): void;
    projectService?: { logger?: { info(message: string): void } };
  };
  serverHost?: Pick<ts.server.ServerHost, "readDirectory" | "watchFile" | "watchDirectory">;
  config: { schema?: string };
}

interface PasteHost {
  runWithTemporaryFileUpdate?(
    rootFile: string,
    updatedText: string,
    cb: (updated: ts.Program, original: ts.Program | undefined, file?: ts.SourceFile) => void,
  ): void;
}

type Columns = Record<string, Record<string, SchemaColumnValue>>;
type AppModelsPlugin = TscPlugin & {
  mailers: ReadonlySet<string>;
  models: ReadonlySet<string>;
  renamedModels: ReadonlyMap<string, string>;
  inherited: ReadonlyMap<string, InheritedDeclarations>;
  fixtureCallers: ReadonlySet<string>;
  urlHelpersCallers: ReadonlySet<string>;
  macros: readonly string[];
};

interface BuildInputs {
  fixtureFiles?: readonly FixtureFile[];
  tableNamePrefixes?: Readonly<Record<string, string>>;
  timeZoneAwareAttributes?: boolean;
  root?: string;
  paths?: Paths;
  manifests?: Readonly<Record<string, string>>;
}

const TABLE_NAME_PREFIXES = ".trails/table-name-prefixes.generated.json";

const SCRIPT = /\.[cm]?tsx?$/u;

function isSource(p: string): boolean {
  return SCRIPT.test(p) && !p.endsWith(".d.ts") && !p.includes("/node_modules/");
}

function isInput(p: string): boolean {
  return isSource(p) || CONSTANT_TABLE.test(p) || ROUTES_AUGMENTATION.test(p);
}

function isVirtualized(plugin: AppModelsPlugin, p: string): boolean {
  return (
    plugin.models.has(p) ||
    plugin.mailers.has(p) ||
    plugin.fixtureCallers.has(p) ||
    plugin.urlHelpersCallers.has(p)
  );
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
  extends: ModuleCache;
  schema?: { path: string; text: string; columns: Columns };
  declaringClasses?: Map<string, { text: string; classes: DeclaringClasses }>;
  constantTables?: Map<string, { text: string; rows: ConstantTableRows }>;
  urlHelpers?: { text: string; included: UrlHelpersIncluded };
  modelMacros?: Parameters<typeof registeredMacros>[1];
}

function inheritedKey(inherited: AppModelsPlugin["inherited"] = new Map()): string {
  return JSON.stringify([...inherited], (_key, value: unknown) => {
    if (typeof value === "function") return { block: (value as MacroBlock)() };
    if (value === undefined) return { undefined: true };
    const [symbol] = Object.getOwnPropertySymbols(Object(value));
    if (symbol !== undefined)
      return [(value as Record<symbol, unknown>)[symbol], Object.entries(value as object)];
    return typeof value === "symbol" ? { symbol: value.description } : value;
  });
}

function subpathsOf(manifests: Readonly<Record<string, string>>): Subpaths {
  const targetsIn = (target: unknown): string[] => {
    if (typeof target === "string") return [target];
    return target && typeof target === "object" ? Object.values(target).flatMap(targetsIn) : [];
  };
  return Object.fromEntries(
    Object.entries(manifests).map(([path, text]) => {
      const dir = path.slice(0, path.lastIndexOf("/"));
      const imports = Object.entries(importsIn(text)).map(([specifier, target]) => {
        const own = targetsIn(target).filter((to) => to.startsWith("./"));
        return [specifier, own.map((to) => File.expandPath(to, dir))];
      });
      return [dir, Object.fromEntries(imports)];
    }),
  );
}

function importsIn(manifest: string): Record<string, unknown> {
  try {
    return (JSON.parse(manifest) as { imports?: Record<string, unknown> } | null)?.imports ?? {};
  } catch {
    return {};
  }
}

/** @noRailsEquivalent PERMANENT */
export function appModelsPlugin(
  typescript: typeof ts,
  files: ReadonlyMap<string, string>,
  schema?: { path: string; text: string },
  caches: Caches = { extends: new Map() },
  {
    fixtureFiles = [],
    tableNamePrefixes,
    timeZoneAwareAttributes,
    root,
    paths,
    manifests = {},
  }: BuildInputs = {},
): AppModelsPlugin {
  const {
    superKeys,
    modelRegistry: registry,
    defaultModels,
    renamedModels,
    modelFiles: models,
    mailerKeys,
    skipListWrites,
    link,
  } = collectImportedBaseDescendants(
    typescript,
    files,
    caches.extends,
    paths,
    subpathsOf(manifests),
  );
  if (
    schema !== undefined &&
    (caches.schema?.path !== schema.path || caches.schema.text !== schema.text)
  ) {
    caches.schema = {
      ...schema,
      columns: withTypeScript(typescript, () => parseSchemaTs(schema.text, schema.path)),
    };
  }
  const tables = (caches.constantTables ??= new Map());
  for (const p of tables.keys()) if (!files.has(p)) tables.delete(p);
  let constantTable: ConstantTableRows | undefined;
  for (const [p, text] of files) {
    if (!CONSTANT_TABLE.test(p)) continue;
    let cached = tables.get(p);
    if (cached?.text !== text) {
      const rows = withTypeScript(typescript, () => {
        using retained = tsParser().createSourceFile(p, text);
        return readConstantTable(retained.sourceFile, undefined)!;
      });
      cached = { text, rows };
      tables.set(p, cached);
    }
    constantTable ??= new Map();
    for (const [cpath, row] of cached.rows) constantTable.set(cpath, row);
  }
  constantTable &&= withRenamedModels(constantTable, renamedModels);
  const routes = [...files].filter(([p]) => ROUTES_AUGMENTATION.test(p));
  const routesText = JSON.stringify(routes);
  if (caches.urlHelpers?.text !== routesText) {
    const included: UrlHelpersIncluded = new Map();
    withTypeScript(typescript, () => {
      for (const [p, text] of routes) {
        using retained = tsParser().createSourceFile(p, text);
        readUrlHelpersIncluded(retained.sourceFile, included);
      }
    });
    caches.urlHelpers = { text: routesText, included };
  }
  const urlHelpersIncluded = caches.urlHelpers.included;
  const urlHelpersCallers = new Set([...urlHelpersIncluded.keys()].map(classKeyFile));
  const parsed = (caches.declaringClasses ??= new Map());
  for (const p of parsed.keys()) if (!files.has(p)) parsed.delete(p);
  const modules = withTypeScript(typescript, () => includesOf(link));
  const included = new Set(
    [...modules.keys()].filter((key) => superKeys.has(key)).map(classKeyFile),
  );
  const modelMacros =
    root === undefined ? undefined : registeredMacros(root, (caches.modelMacros ??= new Map()));
  const usesInherited =
    included.size > 0 ||
    skipListWrites.size > 0 ||
    declaresInheritedColumns(superKeys, (file) => files.get(file)) ||
    [...models].some((p) => declaresInherited(files.get(p)!, modelMacros));
  const isLinked = ({ text, classes }: { text: string; classes: DeclaringClasses }): boolean =>
    callsMacro(text, modelMacros) && [...classes.values()].some(({ constants }) => constants?.size);
  const classesOf = (p: string): DeclaringClasses | undefined => {
    const text = files.get(p);
    if (text === undefined) return undefined;
    let cached = parsed.get(p);
    if (cached?.text !== text || included.has(p) || isLinked(cached)) {
      const classes = withTypeScript(typescript, () => {
        using retained = tsParser().createSourceFile(p, text);
        return declaringClasses(retained.sourceFile, link);
      });
      cached = { text, classes };
      if (!included.has(p) && !/\binclude\(|skipTimeZoneConversionForAttributes/.test(text))
        parsed.set(p, cached);
    }
    return cached.classes;
  };
  const keys = usesInherited ? superKeys : new Map();
  const inherited = withTypeScript(typescript, () =>
    inheritedDeclarations(keys, classesOf, skipListWrites, link, modelMacros),
  );
  const mailers = new Set([...mailerKeys].map(classKeyFile));
  const arModels = createArModelsPlugin({
    modelKeys: new Set(superKeys.keys()),
    mailerKeys,
    modelFiles: models,
    inheritedDeclarations: inherited,
    modelRegistry: registry,
    defaultModels,
    renamedModels,
    schemaColumnsByTable: schema === undefined ? {} : caches.schema!.columns,
    tableNamePrefixes,
    timeZoneAwareAttributes,
    constantTable,
    urlHelpersIncluded,
    modelMacros,
    root,
  });
  const plugin = withFixtureSets(
    {
      ...arModels,
      virtualize: (filePath, source) =>
        models.has(filePath) || mailers.has(filePath) || urlHelpersCallers.has(filePath)
          ? arModels.virtualize(filePath, source)
          : null,
    },
    fixtureFiles,
    registry,
  );
  const fixtureCallers = new Set<string>();
  if (fixtureFiles.length > 0) {
    for (const [p, text] of files) {
      if (isSource(p) && text.includes(".fixtures(")) fixtureCallers.add(p);
    }
  }
  return {
    ...plugin,
    models,
    mailers,
    renamedModels,
    inherited,
    fixtureCallers,
    urlHelpersCallers,
    macros: [...(modelMacros?.entries() ?? [])].map(([name, found]) => `${name}*${found.length}`),
    virtualize(filePath, source) {
      if (
        ![models, mailers, fixtureCallers, urlHelpersCallers].some((files) => files.has(filePath))
      ) {
        return null;
      }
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

      const prefixesPath = `${cwd}/${TABLE_NAME_PREFIXES}`;
      const manifestPath = `${cwd}/package.json`;
      const aliases = (): Paths => {
        const { baseUrl, pathsBasePath, paths = {} } = host.getCompilationSettings?.() ?? {};
        const base = baseUrl ?? (pathsBasePath as string | undefined) ?? cwd;
        const expand = (path: string): string => File.expandPath(path, base);
        return Object.fromEntries(Object.entries(paths).map(([k, to]) => [k, to.map(expand)]));
      };
      const manifestsFor = (files: Iterable<string>): Record<string, string> => {
        const manifests: Record<string, string> = {};
        const seen = new Set<string>();
        for (const file of files) {
          let dir = file;
          while (dir.includes("/")) {
            dir = dir.slice(0, dir.lastIndexOf("/"));
            if (seen.has(dir)) break;
            seen.add(dir);
            const text = origReadFile?.(`${dir}/package.json`);
            if (text !== undefined) manifests[`${dir}/package.json`] = text;
          }
        }
        return manifests;
      };
      const fixturesDir = `${cwd}/test/fixtures`;
      const fixturePaths = (): string[] =>
        (
          (info.serverHost ?? host).readDirectory?.(fixturesDir, [".yml", ".ts"], undefined, [
            "**/*",
          ]) ?? []
        )
          .filter((f) => !f.endsWith(".d.ts"))
          .sort();
      const applicationPath = `${cwd}/config/application.ts`;
      const initializersDir = `${cwd}/config/initializers`;
      const configPaths = (): string[] => [
        applicationPath,
        ...(
          (info.serverHost ?? host).readDirectory?.(
            initializersDir,
            [".ts", ".mts", ".cts"],
            undefined,
            ["*"],
          ) ?? []
        ).sort(),
      ];
      const timeZoneAwareAttributes = (): boolean | undefined => {
        if (textOf(applicationPath) === undefined) return undefined;
        return withTypeScript(tsLib, () =>
          readTimeZoneAwareAttributes(configPaths().map((f) => [f, textOf(f) ?? ""])),
        );
      };
      const tableNamePrefixes = (): Record<string, string> | undefined => {
        const text = textOf(prefixesPath);
        if (text === undefined) return undefined;
        try {
          return Object.fromEntries(
            Object.entries(JSON.parse(text) as Record<string, string>).map(([file, prefix]) => [
              File.expandPath(file, cwd),
              prefix,
            ]),
          );
        } catch (err) {
          log(`could not read ${prefixesPath}: ${message(err)}`);
          return undefined;
        }
      };

      const inputsKey = (): string =>
        [
          ...host.getScriptFileNames().filter((f) => isInput(f)),
          schemaPath,
          prefixesPath,
          manifestPath,
        ]
          .concat(fixturePaths(), configPaths())
          .map((f) => `${f}@${origGetVersion(f)}`)
          .join("\0");

      const caches: Caches = { extends: new Map() };
      const origGetProjectVersion = host.getProjectVersion?.bind(host);
      const changed = (): void => {
        info.project.markAsDirty?.();
        info.project.refreshDiagnostics?.();
      };
      const watchers = [
        info.serverHost?.watchFile(prefixesPath, changed, 2000),
        info.serverHost?.watchFile(manifestPath, changed, 2000),
        info.serverHost?.watchDirectory(fixturesDir, changed, true),
        info.serverHost?.watchFile(applicationPath, changed, 2000),
        info.serverHost?.watchDirectory(initializersDir, changed, false),
      ];
      if (origGetProjectVersion) {
        host.getProjectVersion = () => `${origGetProjectVersion()}+models`;
      }
      let current: { key: string; plugin: AppModelsPlugin | null; version: string } | undefined;
      const pluginFor = (): { plugin: AppModelsPlugin | null; version: string } => {
        const key = origGetProjectVersion?.() ?? inputsKey();
        if (current?.key === key) return current;
        const files = new Map<string, string>();
        for (const f of host.getScriptFileNames()) {
          if (isInput(f)) files.set(f, textOf(f) ?? "");
        }
        const schemaText = textOf(schemaPath);
        const fixtures = fixturePaths();
        const timeZone = timeZoneAwareAttributes();
        let plugin: AppModelsPlugin | null;
        try {
          plugin = appModelsPlugin(
            tsLib,
            files,
            schemaText === undefined ? undefined : { path: schemaPath, text: schemaText },
            caches,
            {
              fixtureFiles: fixtures.map((f) => ({
                path: f.slice(fixturesDir.length + 1),
                text: textOf(f) ?? "",
              })),
              tableNamePrefixes: tableNamePrefixes(),
              timeZoneAwareAttributes: timeZone,
              root: cwd,
              paths: aliases(),
              manifests: manifestsFor(files.keys()),
            },
          );
        } catch (err) {
          log(`could not type the app's models: ${message(err)}`);
          plugin = null;
        }
        const versioned = (paths: readonly string[]): string =>
          paths.map((f) => `${f}@${origGetVersion(f)}`).join(",");
        const tables = host.getScriptFileNames().filter((f) => isInput(f) && !isSource(f));
        const version = `${versioned([schemaPath, prefixesPath, ...tables, ...fixtures])}:${[...(plugin?.models ?? []), ...(plugin?.mailers ?? [])].join(",")}:${[...(plugin?.renamedModels ?? [])].join(",")}:${timeZone}:${inheritedKey(plugin?.inherited)}:${plugin?.macros.join(",")}`;
        current = { key, plugin, version };
        return current;
      };

      const virtualized = new Map<string, Virtualized>();
      const virtualize = (p: string, text: string): string => {
        virtualized.delete(p);
        if (!isSource(p)) return text;
        const { plugin } = pluginFor();
        if (plugin === null || !isVirtualized(plugin, p)) return text;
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

      let pasted: { path: string; text: string } | undefined;
      const pasteHost = host as PasteHost;
      const origTemporaryUpdate = pasteHost.runWithTemporaryFileUpdate?.bind(host);
      pasteHost.runWithTemporaryFileUpdate = (rootFile, updatedText, cb) => {
        if (origTemporaryUpdate !== undefined && !virtualized.has(rootFile)) {
          return origTemporaryUpdate(rootFile, updatedText, cb);
        }
        const original = info.languageService.getProgram();
        pasted = { path: rootFile, text: updatedText };
        info.project.markAsDirty?.();
        try {
          const updated = info.languageService.getProgram()!;
          cb(updated, original, updated.getSourceFile(rootFile));
        } finally {
          pasted = undefined;
          info.project.markAsDirty?.();
        }
      };
      host.getScriptVersion = (p) => {
        const version = origGetVersion(p);
        if (!isSource(p)) return version;
        if (pasted?.path === p) return `${version}+pasted`;
        const { plugin, version: inputs } = pluginFor();
        return plugin !== null && isVirtualized(plugin, p) ? `${version}+${inputs}` : version;
      };
      host.getScriptSnapshot = (p) => {
        const snap = origGetSnapshot(p);
        if (snap === undefined) return snap;
        if (pasted?.path === p) return tsLib.ScriptSnapshot.fromString(pasted.text);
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

      const service = remappedLanguageService(tsLib, info.languageService, (p) => {
        const v = virtualized.get(p);
        return v === undefined || v.deltas.length === 0 ? undefined : v;
      });
      service.dispose = () => {
        for (const watcher of watchers) watcher?.close();
        info.languageService.dispose();
      };
      return service;
    },
  };
}

function remappedLanguageService(
  tsLib: typeof ts,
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
  const textRange = (fileName: string, at: ts.TextRange): ts.TextRange => ({
    pos: forward(fileName, at.pos),
    end: forward(fileName, at.end),
  });
  const range = (fileName: string, at: number | ts.TextRange): number | ts.TextRange =>
    typeof at === "number" ? forward(fileName, at) : textRange(fileName, at);
  const spans = (fileName: string, found: readonly ts.TextSpan[]): ts.TextSpan[] =>
    found.filter((s) => !dropped(fileName, s)).map((s) => span(fileName, s));
  const importClause = (line: string): ts.ImportClause | undefined => {
    const [statement] = tsLib.createSourceFile("", line, tsLib.ScriptTarget.Latest).statements;
    return statement && tsLib.isImportDeclaration(statement) ? statement.importClause : undefined;
  };
  const insertedImports = (
    fileName: string,
    edits: readonly ts.TextChange[],
  ): { specifier: string; change: ts.TextChange }[] => {
    const text = entry(fileName)?.text;
    if (text === undefined) return [];
    const starts = edits
      .filter((e) => dropped(fileName, e.span))
      .map((e) => text.lastIndexOf("\n", e.span.start - 1) + 1);
    return [...new Set(starts)].flatMap((start) => insertedImport(fileName, edits, start) ?? []);
  };
  const insertedImport = (
    fileName: string,
    edits: readonly ts.TextChange[],
    start: number,
  ): { specifier: string; change: ts.TextChange } | undefined => {
    const v = entry(fileName)!;
    const end = v.text.indexOf("\n", start);
    const line = v.text.slice(start, end);
    const inserted = /^import type .+ from "(.+)";$/u.exec(line);
    if (inserted === null) return undefined;
    const edited = edits
      .filter((e) => e.span.start >= start && e.span.start + e.span.length <= end)
      .reverse()
      .reduce(
        (text, { span: { start: from, length }, newText }) =>
          text.slice(0, from - start) + newText + text.slice(from - start + length),
        line,
      );
    const elements = (clause?: ts.ImportClause): readonly ts.ImportSpecifier[] =>
      clause?.namedBindings !== undefined && tsLib.isNamedImports(clause.namedBindings)
        ? clause.namedBindings.elements
        : [];
    const clause = importClause(edited);
    if (clause === undefined) return undefined;
    const isType = (e: ts.ImportSpecifier): boolean => clause.isTypeOnly || e.isTypeOnly;
    const held = new Set(elements(importClause(line)).map((e) => e.name.text));
    const names = elements(clause)
      .filter((e) => !isType(e) || !held.has(e.name.text))
      .map((e) => `${isType(e) ? "type " : ""}${e.name.text}`);
    const binding = [
      ...(clause.name === undefined || clause.isTypeOnly ? [] : [clause.name.text]),
      ...(names.length === 0 ? [] : [`{ ${names.join(", ")} }`]),
    ].join(", ");
    if (binding === "") return undefined;
    const source = tsLib.createSourceFile(fileName, v.source, tsLib.ScriptTarget.Latest);
    const imports = source.statements.filter((st) => tsLib.isImportDeclaration(st));
    const style = imports
      .map(({ moduleSpecifier }) => (moduleSpecifier as ts.StringLiteral).text)
      .find((text) => /^\.\.?\//u.test(text));
    const program = service.getProgram();
    const isTs =
      style === undefined
        ? program?.getCompilerOptions().allowImportingTsExtensions === true
        : /\.[cm]?tsx?$/u.test(style);
    let specifier = inserted[1];
    if (isTs) {
      const tsx = specifier.replace(/\.js$/u, ".tsx");
      const isTsx = program?.getSourceFile(File.expandPath(tsx, File.dirname(fileName)));
      specifier = isTsx ? tsx : specifier.replace(/\.js$/u, ".ts");
    } else if (style !== undefined && !/\.[cm]?jsx?$/u.test(style)) {
      specifier = specifier.replace(/\.js$/u, "");
    }
    const last = imports.at(-1);
    const quote = last?.moduleSpecifier.getText(source)[0] ?? '"';
    const eol = last === undefined ? -1 : v.source.indexOf("\n", last.end);
    return {
      specifier,
      change: {
        span: { start: eol + 1, length: 0 },
        newText: `import ${binding} from ${quote}${specifier}${quote};${v.source.includes("\r\n") ? "\r\n" : "\n"}`,
      },
    };
  };
  const changes = (fileName: string, edits: readonly ts.TextChange[]): ts.TextChange[] => {
    return [
      ...insertedImports(fileName, edits).map((e) => e.change),
      ...edits
        .filter((e) => !dropped(fileName, e.span))
        .map((e) => ({ ...e, span: span(fileName, e.span) })),
    ];
  };
  const fileChanges = (edits: readonly ts.FileTextChanges[]): ts.FileTextChanges[] =>
    edits.map((e) => ({ ...e, textChanges: changes(e.fileName, e.textChanges) }));
  const codeAction = <T extends ts.CodeAction>(action: T): T => {
    const [added] = action.changes.flatMap((c) => insertedImports(c.fileName, c.textChanges));
    return {
      ...action,
      ...(added && { description: `Add import from "${added.specifier}"` }),
      changes: fileChanges(action.changes),
    };
  };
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
  const barItem = (fileName: string, item: ts.NavigationBarItem): ts.NavigationBarItem => {
    const kept = spans(fileName, item.spans);
    return {
      ...item,
      spans: kept.length > 0 ? kept : item.spans.map((s) => span(fileName, s)),
      childItems: barItems(fileName, item.childItems),
    };
  };
  const barItems = (fileName: string, items: ts.NavigationBarItem[]): ts.NavigationBarItem[] =>
    items
      .filter((item) => item.spans.length === 0 || !item.spans.every((s) => dropped(fileName, s)))
      .map((item) => barItem(fileName, item));
  const isGenerated = ({ file, span: { start, length } }: ts.CallHierarchyItem): boolean => {
    const v = entry(file);
    return v !== undefined && isInserted(v, start) && isInserted(v, start + length);
  };
  const callItem = (item: ts.CallHierarchyItem): ts.CallHierarchyItem => ({
    ...item,
    span: span(item.file, item.span),
    selectionSpan: span(item.file, item.selectionSpan),
  });
  const selection = (fileName: string, found: ts.SelectionRange): ts.SelectionRange => ({
    textSpan: span(fileName, found.textSpan),
    ...(found.parent && { parent: selection(fileName, found.parent) }),
  });
  const classified = <T extends { textSpan: ts.TextSpan }>(fileName: string, found: T[]): T[] =>
    found
      .filter((c) => !dropped(fileName, c.textSpan))
      .map((c) => ({ ...c, textSpan: span(fileName, c.textSpan) }));
  const sourceService = (fileName: string, source: string): ts.LanguageService =>
    tsLib.createLanguageService(
      {
        getScriptFileNames: () => [fileName],
        getScriptVersion: () => "1",
        getScriptSnapshot: () => tsLib.ScriptSnapshot.fromString(source),
        getCurrentDirectory: () => "",
        getCompilationSettings: () => ({}),
        getDefaultLibFileName: () => "",
        fileExists: () => false,
        readFile: () => undefined,
      },
      undefined,
      tsLib.LanguageServiceMode.Syntactic,
    );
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
      .map(codeAction);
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
  proxy.getCompletionEntryDetails = (fileName, position, ...rest) => {
    const details = service.getCompletionEntryDetails(
      fileName,
      forward(fileName, position),
      ...rest,
    );
    return (
      (details?.codeActions && {
        ...details,
        codeActions: details.codeActions.map(codeAction),
      }) ??
      details
    );
  };
  proxy.getCompletionEntrySymbol = (fileName, position, ...rest) =>
    service.getCompletionEntrySymbol(fileName, forward(fileName, position), ...rest);
  proxy.getSyntacticClassifications = (fileName: string, textSpan: ts.TextSpan, ...rest: []) =>
    classified(
      fileName,
      service.getSyntacticClassifications(fileName, virtualSpan(fileName, textSpan), ...rest),
    );
  proxy.getSemanticClassifications = (fileName: string, textSpan: ts.TextSpan, ...rest: []) =>
    classified(
      fileName,
      service.getSemanticClassifications(fileName, virtualSpan(fileName, textSpan), ...rest),
    );
  proxy.getNameOrDottedNameSpan = (fileName, startPos, endPos) => {
    const found = service.getNameOrDottedNameSpan(
      fileName,
      forward(fileName, startPos),
      forward(fileName, endPos),
    );
    return found && span(fileName, found);
  };
  proxy.getBreakpointStatementAtPosition = (fileName, position) => {
    const found = service.getBreakpointStatementAtPosition(fileName, forward(fileName, position));
    return found && span(fileName, found);
  };
  proxy.getSpanOfEnclosingComment = (fileName, position, ...rest) => {
    const found = service.getSpanOfEnclosingComment(fileName, forward(fileName, position), ...rest);
    return found && span(fileName, found);
  };
  proxy.getSmartSelectionRange = (fileName, position) =>
    selection(fileName, service.getSmartSelectionRange(fileName, forward(fileName, position)));
  proxy.getFileReferences = (fileName) =>
    service
      .getFileReferences(fileName)
      .filter((r) => !dropped(r.fileName, r.textSpan))
      .map(located);
  proxy.getNavigationBarItems = (fileName) =>
    barItems(fileName, service.getNavigationBarItems(fileName));
  proxy.prepareCallHierarchy = (fileName, position) => {
    const found = service.prepareCallHierarchy(fileName, forward(fileName, position));
    if (Array.isArray(found)) return found.filter((item) => !isGenerated(item)).map(callItem);
    return found && !isGenerated(found) ? callItem(found) : undefined;
  };
  proxy.provideCallHierarchyIncomingCalls = (fileName, position) =>
    service
      .provideCallHierarchyIncomingCalls(fileName, forward(fileName, position))
      .filter(({ from }) => !isGenerated(from))
      .map(({ from, fromSpans }) => ({
        from: callItem(from),
        fromSpans: spans(from.file, fromSpans),
      }))
      .filter(({ fromSpans }) => fromSpans.length > 0);
  proxy.provideCallHierarchyOutgoingCalls = (fileName, position) =>
    service
      .provideCallHierarchyOutgoingCalls(fileName, forward(fileName, position))
      .filter(({ to }) => !isGenerated(to))
      .map(({ to, fromSpans }) => ({ to: callItem(to), fromSpans: spans(fileName, fromSpans) }))
      .filter(({ fromSpans }) => fromSpans.length > 0);
  proxy.getTodoComments = (fileName, descriptors) =>
    service
      .getTodoComments(fileName, descriptors)
      .filter((todo) => !dropped(fileName, { start: todo.position, length: 0 }))
      .map((todo) => ({
        ...todo,
        position: span(fileName, { start: todo.position, length: 0 }).start,
      }));
  proxy.getBraceMatchingAtPosition = (fileName, position) =>
    spans(fileName, service.getBraceMatchingAtPosition(fileName, forward(fileName, position)));
  proxy.getIndentationAtPosition = (fileName, position, options) =>
    service.getIndentationAtPosition(fileName, forward(fileName, position), options);
  proxy.getDocCommentTemplateAtPosition = (fileName, position, ...rest) =>
    service.getDocCommentTemplateAtPosition(fileName, forward(fileName, position), ...rest);
  proxy.isValidBraceCompletionAtPosition = (fileName, position, openingBrace) =>
    service.isValidBraceCompletionAtPosition(fileName, forward(fileName, position), openingBrace);
  proxy.getJsxClosingTagAtPosition = (fileName, position) =>
    service.getJsxClosingTagAtPosition(fileName, forward(fileName, position));
  proxy.getLinkedEditingRangeAtPosition = (fileName, position) => {
    const info = service.getLinkedEditingRangeAtPosition(fileName, forward(fileName, position));
    return info && { ...info, ranges: spans(fileName, info.ranges) };
  };
  proxy.toLineColumnOffset = (fileName, position) => {
    const v = entry(fileName);
    if (v === undefined) return service.toLineColumnOffset!(fileName, position);
    const [line, character] = toLineAndCharacter(v.source, position);
    return { line, character };
  };
  for (const name of [
    "toggleLineComment",
    "toggleMultilineComment",
    "commentSelection",
    "uncommentSelection",
  ] as const) {
    proxy[name] = (fileName, at) => {
      const v = entry(fileName);
      return (v === undefined ? service : sourceService(fileName, v.source))[name](fileName, at);
    };
  }
  proxy.getMoveToRefactoringFileSuggestions = (fileName, positionOrRange, ...rest) =>
    service.getMoveToRefactoringFileSuggestions(
      fileName,
      range(fileName, positionOrRange),
      ...rest,
    );
  proxy.preparePasteEditsForFile = (fileName, copiedTextRanges) =>
    service.preparePasteEditsForFile(
      fileName,
      copiedTextRanges.map((at) => textRange(fileName, at)),
    );
  proxy.getPasteEdits = (args, formatOptions) => {
    const { targetFile, pasteLocations, copiedFrom } = args;
    const pasted = service.getPasteEdits(
      {
        ...args,
        pasteLocations: pasteLocations.map((at) => textRange(targetFile, at)),
        copiedFrom: copiedFrom && {
          file: copiedFrom.file,
          range: copiedFrom.range.map((at) => textRange(copiedFrom.file, at)),
        },
      },
      formatOptions,
    );
    return { ...pasted, edits: fileChanges(pasted.edits) };
  };
  proxy.organizeImports = (...args) => fileChanges(service.organizeImports(...args));
  proxy.getEditsForFileRename = (...args) => fileChanges(service.getEditsForFileRename(...args));
  proxy.getNavigateToItems = (...args) =>
    service
      .getNavigateToItems(...args)
      .filter((item) => !dropped(item.fileName, item.textSpan))
      .map((item) => ({ ...item, textSpan: span(item.fileName, item.textSpan) }));
  proxy.provideInlayHints = (fileName, textSpan, ...rest) =>
    service
      .provideInlayHints(fileName, virtualSpan(fileName, textSpan), ...rest)
      .filter((hint) => !dropped(fileName, { start: hint.position, length: 0 }))
      .map((hint) => ({
        ...hint,
        position: span(fileName, { start: hint.position, length: 0 }).start,
        ...(hint.displayParts && {
          displayParts: hint.displayParts.map((part) =>
            part.span && part.file ? { ...part, span: span(part.file, part.span) } : part,
          ),
        }),
      }));
  return proxy;
}

export default init;
