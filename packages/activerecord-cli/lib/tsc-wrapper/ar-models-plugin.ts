import type { TscPlugin, VirtualizeOutput } from "@blazetrails/tsc-core";
import {
  virtualize,
  type ModelTable,
  type SchemaScopes,
} from "../type-virtualization/virtualize.js";
import { classKey, classKeyFile } from "../type-virtualization/transitive-extends-walker.js";
import type { WalkOptions } from "../type-virtualization/walker.js";
import { resolveAutoImports } from "../type-virtualization/auto-import.js";
import type { SchemaColumnValue } from "../type-virtualization/synthesize.js";

const STATIC_BLOCK_PATTERN = /\bstatic\s*\{/;
const INCLUDE_CALL_PATTERN = /^\s*include\s*\(/m;
const ACTIVESUPPORT_INCLUDE_IMPORT_PATTERN =
  /import\s*\{[^}]*\binclude\b(?!\s+as\s+(?!include\b))[^}]*\}\s*from\s*["']@blazetrails\/activesupport["']/;

export interface ArModelsPluginOptions {
  modelKeys: ReadonlySet<string>;
  modelRegistry: ReadonlyMap<string, string>;
  defaultModels?: ReadonlySet<string>;
  modelFiles?: ReadonlySet<string>;
  schemaColumnsByTable?: Readonly<Record<string, Readonly<Record<string, SchemaColumnValue>>>>;
  schemaScopes?: SchemaScopes;
  modelSuperKeys?: ReadonlyMap<string, string>;
  onModel?: (missing: ModelTable) => void;
  timeZoneAwareAttributes?: boolean;
}

export function createArModelsPlugin(opts: ArModelsPluginOptions): TscPlugin {
  const {
    modelKeys,
    modelRegistry,
    defaultModels,
    modelFiles,
    schemaColumnsByTable,
    schemaScopes,
    modelSuperKeys,
    onModel,
    timeZoneAwareAttributes,
  } = opts;
  const files = new Set(modelFiles);
  if (modelFiles === undefined) for (const key of modelKeys) files.add(classKeyFile(key));
  const hasSchemaColumns =
    (schemaColumnsByTable && Object.keys(schemaColumnsByTable).length > 0) ||
    (schemaScopes?.size ?? 0) > 0;

  function shouldVirtualize(filePath: string, text: string): boolean {
    if (INCLUDE_CALL_PATTERN.test(text) && ACTIVESUPPORT_INCLUDE_IMPORT_PATTERN.test(text)) {
      return true;
    }
    if (!files.has(filePath)) return false;
    return hasSchemaColumns || STATIC_BLOCK_PATTERN.test(text);
  }

  return {
    name: "ar-models",
    extensions: [".ts", ".tsx", ".mts", ".cts"],
    virtualize(filePath, source): VirtualizeOutput | null {
      if (!shouldVirtualize(filePath, source)) return null;
      const isModelClass: WalkOptions["isModelClass"] = (cls) =>
        cls.name !== undefined && modelKeys.has(classKey(filePath, cls.name.text));
      const prependImports = resolveAutoImports(
        source,
        filePath,
        modelRegistry,
        { isModelClass },
        defaultModels,
      );
      const result = virtualize(source, filePath, {
        isModelClass,
        prependImports,
        schemaColumnsByTable,
        schemaScopes,
        modelSuperKeys,
        onModel,
        timeZoneAwareAttributes,
      });
      return { ts: result.text, deltas: result.deltas };
    },
  };
}
