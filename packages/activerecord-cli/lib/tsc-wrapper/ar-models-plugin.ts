import type { TscPlugin, VirtualizeOutput } from "@blazetrails/tsc-core";
import {
  virtualize,
  type ModelTable,
  type SchemaScopes,
} from "../type-virtualization/virtualize.js";
import { classKey, classKeyFile } from "../type-virtualization/transitive-extends-walker.js";
import type { InheritedDeclarations } from "../type-virtualization/inherited-declarations.js";
import type { WalkOptions } from "../type-virtualization/walker.js";
import {
  computeRelativeImport,
  resolveAutoImports,
  selfNamedTargets,
} from "../type-virtualization/auto-import.js";
import {
  constantTableTargets,
  type ConstantTableRows,
} from "../type-virtualization/constant-table.js";
import {
  urlHelpersInterfaces,
  type UrlHelpersIncluded,
} from "../type-virtualization/url-helpers-included.js";
import * as ts from "../type-virtualization/ts-ast.js";
import { walk } from "../type-virtualization/walker.js";
import { addAssociations, type ModelMacros } from "../type-virtualization/model-macros.js";
import type { SchemaColumnValue } from "../type-virtualization/synthesize.js";

const STATIC_BLOCK_PATTERN = /\bstatic\s*\{/;
const INCLUDE_CALL_PATTERN = /^\s*include\s*\(/m;
const ACTIVESUPPORT_INCLUDE_IMPORT_PATTERN =
  /import\s*\{[^}]*\binclude\b(?!\s+as\s+(?!include\b))[^}]*\}\s*from\s*["']@blazetrails\/activesupport["']/;

export interface ArModelsPluginOptions {
  modelKeys: ReadonlySet<string>;
  mailerKeys?: ReadonlySet<string>;
  modelRegistry: ReadonlySet<string>;
  defaultModels?: ReadonlySet<string>;
  modelFiles?: ReadonlySet<string>;
  schemaColumnsByTable?: Readonly<Record<string, Readonly<Record<string, SchemaColumnValue>>>>;
  schemaScopes?: SchemaScopes;
  modelSuperKeys?: ReadonlyMap<string, string>;
  inheritedDeclarations?: ReadonlyMap<string, InheritedDeclarations>;
  onModel?: (missing: ModelTable) => void;
  timeZoneAwareAttributes?: boolean;
  tableNamePrefixes?: Readonly<Record<string, string>>;
  constantTable?: ConstantTableRows;
  urlHelpersIncluded?: UrlHelpersIncluded;
  modelMacros?: ModelMacros;
  root?: string;
}

/** @noRailsEquivalent PERMANENT */
export function associationTargetsOf(
  constantTable: ConstantTableRows | undefined,
  filePath: string,
  source: string,
  isModelClass: WalkOptions["isModelClass"],
  modelKeys: { has(key: string): boolean },
  inheritedDeclarations: ReadonlyMap<string, InheritedDeclarations> | undefined,
  modelRegistry: ReadonlySet<string>,
  defaultModels?: ReadonlySet<string>,
  root?: string,
  modelMacros?: ModelMacros,
): Map<string, string> {
  using retained = ts.tsParser().createSourceFile(filePath, source);
  const classes = walk(retained.sourceFile, { isModelClass, inheritedDeclarations });
  for (const info of classes) {
    const inherited = inheritedDeclarations?.get(classKey(filePath, info.name));
    addAssociations(info, inherited?.superclasses, modelMacros);
  }
  if (constantTable === undefined) {
    return selfNamedTargets(classes, filePath, modelRegistry, defaultModels, { root });
  }
  return constantTableTargets(
    constantTable,
    filePath,
    classes,
    computeRelativeImport,
    (file, name) => modelKeys.has(classKey(file, name)),
    (file, name) => inheritedDeclarations?.get(classKey(file, name))?.reflections,
  );
}

export function createArModelsPlugin(opts: ArModelsPluginOptions): TscPlugin {
  const {
    modelKeys,
    mailerKeys = new Set<string>(),
    modelRegistry,
    defaultModels,
    modelFiles,
    schemaColumnsByTable,
    schemaScopes,
    modelSuperKeys,
    inheritedDeclarations,
    onModel,
    timeZoneAwareAttributes,
    tableNamePrefixes,
    constantTable,
    urlHelpersIncluded,
    modelMacros,
    root,
  } = opts;
  const files = new Set(modelFiles);
  if (modelFiles === undefined) for (const key of modelKeys) files.add(classKeyFile(key));
  const mailerFiles = new Set([...mailerKeys].map(classKeyFile));
  const includedFiles = new Set(
    [...(inheritedDeclarations ?? [])]
      .filter(([, { includedCalls }]) => includedCalls)
      .map(([key]) => classKeyFile(key)),
  );
  const hasSchemaColumns =
    (schemaColumnsByTable && Object.keys(schemaColumnsByTable).length > 0) ||
    (schemaScopes?.size ?? 0) > 0;

  function shouldVirtualize(filePath: string, text: string): boolean {
    if (INCLUDE_CALL_PATTERN.test(text) && ACTIVESUPPORT_INCLUDE_IMPORT_PATTERN.test(text)) {
      return true;
    }
    if (mailerFiles.has(filePath)) return true;
    if (urlHelpersInterfaces(urlHelpersIncluded, filePath).length > 0) return true;
    if (!files.has(filePath)) return false;
    return hasSchemaColumns || includedFiles.has(filePath) || STATIC_BLOCK_PATTERN.test(text);
  }

  return {
    name: "ar-models",
    extensions: [".ts", ".tsx", ".mts", ".cts"],
    virtualize(filePath, source): VirtualizeOutput | null {
      if (!shouldVirtualize(filePath, source)) return null;
      const isModelClass: WalkOptions["isModelClass"] = (cls) =>
        cls.name !== undefined && modelKeys.has(classKey(filePath, cls.name.text));
      const isMailerClass: WalkOptions["isModelClass"] = (cls) =>
        cls.name !== undefined && mailerKeys.has(classKey(filePath, cls.name.text));
      const associationTargets = associationTargetsOf(
        constantTable,
        filePath,
        source,
        isModelClass,
        modelKeys,
        inheritedDeclarations,
        modelRegistry,
        defaultModels,
        root,
        modelMacros,
      );
      const prependImports = resolveAutoImports(
        source,
        filePath,
        modelRegistry,
        { isModelClass, inheritedDeclarations, modelMacros },
        defaultModels,
        associationTargets,
        { constantTable, root },
      );
      const result = virtualize(source, filePath, {
        isModelClass,
        isMailerClass: mailerFiles.has(filePath) ? isMailerClass : undefined,
        prependImports: [...prependImports, ...urlHelpersInterfaces(urlHelpersIncluded, filePath)],
        schemaColumnsByTable,
        schemaScopes,
        modelSuperKeys,
        inheritedDeclarations,
        onModel,
        timeZoneAwareAttributes,
        tableNamePrefixes,
        associationTargets,
        modelMacros,
      });
      if (result.text === source && mailerFiles.has(filePath)) return null;
      return { ts: result.text, deltas: result.deltas };
    },
  };
}
