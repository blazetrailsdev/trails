import type { TscPlugin, VirtualizeOutput } from "@blazetrails/tsc-core";
import {
  virtualize,
  type ModelTable,
  type SchemaScopes,
} from "../type-virtualization/virtualize.js";
import {
  classKey,
  classKeyFile,
  classKeyName,
} from "../type-virtualization/transitive-extends-walker.js";
import {
  isAssociationCall,
  type InheritedDeclarations,
} from "../type-virtualization/inherited-declarations.js";
import type { AssociationCall, WalkOptions } from "../type-virtualization/walker.js";
import {
  computeType,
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
import { membersOf, type ModelMacros } from "../type-virtualization/model-macros.js";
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
export function macroAssociationsOf(
  filePath: string,
  source: string,
  {
    isModelClass,
    modelKeys,
    inheritedDeclarations,
    modelRegistry,
    modelMacros,
    constantTable,
    root,
  }: Pick<WalkOptions, "isModelClass" | "inheritedDeclarations"> &
    Pick<ArModelsPluginOptions, "modelRegistry" | "modelMacros" | "constantTable" | "root"> & {
      modelKeys: { has(key: string): boolean };
    },
): Map<string, AssociationCall[]> {
  const out = new Map<string, AssociationCall[]>();
  if (![...(modelMacros?.keys() ?? [])].some((name) => source.includes(`.${name}(`))) return out;
  using retained = ts.tsParser().createSourceFile(filePath, source);
  for (const info of walk(retained.sourceFile, { isModelClass, inheritedDeclarations })) {
    if (info.skip) continue;
    const { superclasses = [], reflections = [] } =
      inheritedDeclarations?.get(classKey(filePath, info.name)) ?? {};
    const isResolved = (call: AssociationCall, className: string): boolean => {
      const isDeclaredHere = modelKeys.has(classKey(filePath, className));
      if (call.inScope || isDeclaredHere) {
        return isDeclaredHere || [...modelRegistry].some((key) => classKeyName(key) === className);
      }
      const targets = constantTableTargets(
        constantTable ?? new Map(),
        filePath,
        [{ ...info, calls: [call] }],
        computeRelativeImport,
        (file, name) => modelKeys.has(classKey(file, name)),
      );
      const namespaces = { constantTable, root };
      return (
        targets.size > 0 ||
        computeType(modelRegistry, filePath, className, namespaces) !== undefined
      );
    };
    const reflected = new Set(
      [...info.calls.filter(isAssociationCall), ...reflections.map(({ call }) => call)].map(
        ({ name }) => name,
      ),
    );
    const added = info.calls
      .filter((call) => call.kind === "macro")
      .flatMap((call) => membersOf(call, info, superclasses, modelMacros, undefined, constantTable))
      .flatMap(({ associations = [] }) => associations);
    for (const { kind, name, className, inScope } of added) {
      const call = { kind, name, options: { className: JSON.stringify(className) }, inScope };
      if (reflected.has(name) || !isResolved(call, className)) continue;
      reflected.add(name);
      out.set(info.name, [...(out.get(info.name) ?? []), call]);
    }
  }
  return out;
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
  macroAssociations?: WalkOptions["macroAssociations"],
): Map<string, string> {
  using retained = ts.tsParser().createSourceFile(filePath, source);
  const classes = walk(retained.sourceFile, {
    isModelClass,
    inheritedDeclarations,
    macroAssociations,
  });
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
      const macroAssociations = macroAssociationsOf(filePath, source, {
        ...opts,
        isModelClass,
      });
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
        macroAssociations,
      );
      const prependImports = resolveAutoImports(
        source,
        filePath,
        modelRegistry,
        { isModelClass, inheritedDeclarations, macroAssociations },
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
        macroAssociations,
        modelMacros,
        constantTable,
      });
      if (result.text === source && mailerFiles.has(filePath)) return null;
      return { ts: result.text, deltas: result.deltas };
    },
  };
}
