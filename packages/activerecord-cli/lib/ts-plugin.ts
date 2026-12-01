import type ts from "typescript-5";
import type { TscPlugin } from "@blazetrails/tsc-core";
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

function classesExtending(typescript: typeof ts, fileName: string, text: string): Extends {
  const sf = typescript.createSourceFile(fileName, text, typescript.ScriptTarget.Latest, false);
  const imported = new Map<string, string>();
  const out: [string, string][] = [];
  for (const statement of sf.statements) {
    const bindings = typescript.isImportDeclaration(statement)
      ? statement.importClause?.namedBindings
      : undefined;
    if (bindings !== undefined && typescript.isNamedImports(bindings)) {
      for (const el of bindings.elements) {
        imported.set(el.name.text, (el.propertyName ?? el.name).text);
      }
    }
    if (!typescript.isClassDeclaration(statement) || statement.name === undefined) continue;
    for (const clause of statement.heritageClauses ?? []) {
      if (clause.token !== typescript.SyntaxKind.ExtendsKeyword) continue;
      const expr = clause.types[0]?.expression;
      const parent =
        expr === undefined
          ? undefined
          : typescript.isIdentifier(expr)
            ? (imported.get(expr.text) ?? expr.text)
            : typescript.isPropertyAccessExpression(expr)
              ? expr.name.text
              : undefined;
      if (parent !== undefined) out.push([statement.name.text, parent]);
    }
  }
  return out;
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
  const names = new Set(["Base"]);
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
    baseNames: [...names],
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

      const virtualize = (p: string, text: string): string => {
        if (!isSource(p)) return text;
        const { plugin } = pluginFor();
        if (plugin === null || !plugin.models.has(p)) return text;
        try {
          return plugin.virtualize(p, text)?.ts ?? text;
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

      return info.languageService;
    },
  };
}

export default init;
