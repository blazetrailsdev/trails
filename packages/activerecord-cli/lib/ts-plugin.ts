import type ts from "typescript-5";
import type { TscPlugin } from "@blazetrails/tsc-core";
import { createArModelsPlugin } from "./tsc-wrapper/ar-models-plugin.js";
import { parseSchemaTs } from "./tsc-wrapper/schema-ts-parser.js";
import { useTypeScript } from "./type-virtualization/ts-ast.js";
import type { SchemaColumnValue } from "./type-virtualization/synthesize.js";

interface PluginCreateInfo {
  languageService: ts.LanguageService;
  languageServiceHost: ts.LanguageServiceHost;
  project: { getCurrentDirectory(): string };
  config: { schema?: string };
}

type Columns = Record<string, Record<string, SchemaColumnValue>>;

const EXTENDS = /\bclass\s+([\w$]+)\s+extends\s+([\w$.]+)/gu;
const SCRIPT = /\.[cm]?tsx?$/u;

let schemaMemo: { text: string; columns: Columns } | undefined;

/** @noRailsEquivalent PERMANENT */
export function appModelsPlugin(
  typescript: typeof ts,
  files: ReadonlyMap<string, string>,
  schema?: { path: string; text: string },
): TscPlugin {
  useTypeScript(typescript);
  const parents = new Map<string, [parent: string, path: string]>();
  for (const [p, text] of files) {
    if (!SCRIPT.test(p) || p.endsWith(".d.ts") || p.includes("/node_modules/")) continue;
    for (const m of text.matchAll(EXTENDS)) parents.set(m[1], [m[2].split(".").at(-1)!, p]);
  }
  const names = new Set(["Base"]);
  const registry = new Map<string, string>();
  for (let grew = true; grew; ) {
    grew = false;
    for (const [name, [parent, p]] of parents) {
      if (!names.has(parent) || names.has(name)) continue;
      names.add(name);
      registry.set(name, p);
      grew = true;
    }
  }
  if (schema !== undefined && schemaMemo?.text !== schema.text) {
    let columns: Columns;
    try {
      columns = parseSchemaTs(schema.text, schema.path);
    } catch {
      columns = {};
    }
    schemaMemo = { text: schema.text, columns };
  }
  const models = new Set(registry.values());
  const plugin = createArModelsPlugin({
    baseNames: [...names],
    modelRegistry: registry,
    schemaColumnsByTable: schema === undefined ? {} : schemaMemo!.columns,
  });
  return {
    ...plugin,
    virtualize(filePath, source) {
      if (!models.has(filePath)) return null;
      try {
        return plugin.virtualize(filePath, source);
      } catch {
        return null;
      }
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

      const textOf = (p: string): string | undefined => {
        const snap = origGetSnapshot(p);
        return snap !== undefined ? snap.getText(0, snap.getLength()) : origReadFile?.(p);
      };

      const virtualize = (p: string, text: string): string => {
        const files = new Map<string, string>();
        for (const f of host.getScriptFileNames()) files.set(f, textOf(f) ?? "");
        files.set(p, text);
        const schemaText = textOf(schemaPath);
        const plugin = appModelsPlugin(
          tsLib,
          files,
          schemaText === undefined ? undefined : { path: schemaPath, text: schemaText },
        );
        return plugin.virtualize(p, text)?.ts ?? text;
      };

      host.getScriptSnapshot = (p) => {
        const snap = origGetSnapshot(p);
        if (snap === undefined || !SCRIPT.test(p) || p.endsWith(".d.ts")) return snap;
        const text = snap.getText(0, snap.getLength());
        const out = virtualize(p, text);
        return out === text ? snap : tsLib.ScriptSnapshot.fromString(out);
      };
      if (origReadFile) {
        host.readFile = (p, enc) => {
          const text = origReadFile(p, enc);
          if (text === undefined || !SCRIPT.test(p) || p.endsWith(".d.ts")) return text;
          return virtualize(p, text);
        };
      }

      return info.languageService;
    },
  };
}

export default init;
