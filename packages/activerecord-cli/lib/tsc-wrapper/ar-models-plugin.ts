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
  type Reflection,
} from "../type-virtualization/inherited-declarations.js";
import type { AssociationCall, RuntimeCall, WalkOptions } from "../type-virtualization/walker.js";
import {
  computeType,
  computeRelativeImport,
  resolveAutoImports,
  selfNamedTargets,
} from "../type-virtualization/auto-import.js";
import {
  constantTableTargets,
  cpathOf,
  type ConstantTableRows,
} from "../type-virtualization/constant-table.js";
import {
  urlHelpersInterfaces,
  type UrlHelpersIncluded,
} from "../type-virtualization/url-helpers-included.js";
import * as ts from "../type-virtualization/ts-ast.js";
import { walk } from "../type-virtualization/walker.js";
import {
  membersOf,
  type CallingClass,
  type ModelMacros,
} from "../type-virtualization/model-macros.js";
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

type MacroOptions = Pick<WalkOptions, "inheritedDeclarations"> &
  Pick<ArModelsPluginOptions, "modelRegistry" | "modelMacros" | "constantTable" | "root"> & {
    modelKeys: { has(key: string): boolean };
  };

function macroReflectionsOf(
  info: CallingClass,
  superclasses: readonly CallingClass[],
  { modelKeys, modelRegistry, modelMacros, constantTable = new Map(), root }: MacroOptions,
): Reflection[] {
  const { fileName, name: owner } = info;
  const isModel = (file: string, name: string): boolean => modelKeys.has(classKey(file, name));
  const isResolved = (call: AssociationCall, className: string): boolean =>
    constantTableTargets(
      constantTable,
      fileName,
      [{ name: owner, calls: [call] }],
      computeRelativeImport,
      isModel,
    ).size > 0 ||
    computeType(modelRegistry, fileName, className, { constantTable, root }) !== undefined;
  return info.calls
    .filter((call) => call.kind === "macro")
    .flatMap((macro) => {
      const isIncluded = info.includedCalls?.includes(macro) ?? false;
      return membersOf(macro, info, superclasses, modelMacros, undefined, constantTable)
        .flatMap(({ associations = [] }) => associations)
        .flatMap(({ kind, name, className, inScope = false }) => {
          const call = (named: string, isInScope = false): AssociationCall => {
            return {
              kind,
              name,
              options: { className: JSON.stringify(named) },
              inScope: isInScope,
            };
          };
          const reflection = { fileName, className: owner };
          if (!isIncluded && isModel(fileName, className)) {
            return [{ ...reflection, call: call(className, true) }];
          }
          if (!inScope) {
            return isResolved(call(className), className)
              ? [{ ...reflection, call: call(className) }]
              : [];
          }
          const keys = [...modelRegistry].filter((key) => classKeyName(key) === className);
          if (!isIncluded)
            return keys.length > 0 ? [{ ...reflection, call: call(className, true) }] : [];
          if (keys.length !== 1) return [];
          const cpath = cpathOf(constantTable, classKeyFile(keys[0]), className);
          const named = cpath === undefined ? className : `::${cpath}`;
          return isResolved(call(named), named) ? [{ ...reflection, call: call(named) }] : [];
        });
    });
}

/** @noRailsEquivalent PERMANENT */
export function macroAssociationsOf(
  filePath: string,
  source: string,
  options: MacroOptions & Pick<WalkOptions, "isModelClass">,
): Map<string, AssociationCall[]> {
  const { isModelClass, inheritedDeclarations = new Map(), modelMacros = new Map() } = options;
  const out = new Map<string, AssociationCall[]>();
  const isMacro = ({ kind }: RuntimeCall): boolean => kind === "macro";
  if (
    ![...modelMacros.keys()].some((name) => source.includes(`.${name}(`)) &&
    ![...inheritedDeclarations].some(
      ([key, { includedCalls }]) => includedCalls?.some(isMacro) && classKeyFile(key) === filePath,
    )
  ) {
    return out;
  }
  using retained = ts.tsParser().createSourceFile(filePath, source);
  for (const info of walk(retained.sourceFile, { isModelClass, inheritedDeclarations })) {
    if (info.skip) continue;
    const { superclasses = [], reflections = [] } =
      inheritedDeclarations.get(classKey(filePath, info.name)) ?? {};
    const inherited = [...reflections, ...macroReflections(superclasses, options)];
    const reflected = new Set(
      [...info.calls.filter(isAssociationCall), ...inherited.map(({ call }) => call)].map(
        ({ name }) => name,
      ),
    );
    for (const { call } of macroReflectionsOf(info, superclasses, options)) {
      if (reflected.has(call.name)) continue;
      reflected.add(call.name);
      out.set(info.name, [...(out.get(info.name) ?? []), call]);
    }
  }
  return out;
}

function macroReflections(classes: readonly CallingClass[], options: MacroOptions): Reflection[] {
  return classes.flatMap((klass, i) => macroReflectionsOf(klass, classes.slice(0, i), options));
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
  modelMacros?: ModelMacros,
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
  const ofConstant = (reflection: Reflection): Reflection[] => {
    const { fileName, call } = reflection;
    if (!call.inScope) return [reflection];
    const name: string = JSON.parse(call.options.className);
    const keys = modelKeys.has(classKey(fileName, name))
      ? [classKey(fileName, name)]
      : [...modelRegistry].filter((key) => classKeyName(key) === name);
    const cpath =
      keys.length === 1 ? cpathOf(constantTable, classKeyFile(keys[0]), name) : undefined;
    if (cpath === undefined) return [];
    return [
      {
        ...reflection,
        call: { ...call, options: { className: JSON.stringify(`::${cpath}`) } },
      },
    ];
  };
  return constantTableTargets(
    constantTable,
    filePath,
    classes,
    computeRelativeImport,
    (file, name) => modelKeys.has(classKey(file, name)),
    (file, name) => {
      const inherited = inheritedDeclarations?.get(classKey(file, name)) ?? {};
      const { superclasses = [], declaring = [], reflections = [] } = inherited;
      const options = { modelKeys, modelRegistry, modelMacros, constantTable, root };
      const added = macroReflections([...superclasses, ...declaring], options);
      const first = new Map(added.map((r) => [r.call.name, r] as const).reverse());
      return [...reflections, ...[...first.values()].flatMap(ofConstant)];
    },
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
        modelMacros,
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
