import type * as ts from "./ts-ast.js";
import type { CallingClass, ModelMacros } from "./model-macros.js";
import type { Link } from "./module-links.js";
import {
  dynamicSkippedAttributes,
  readChangedConstants,
  walk,
  type AliasAttributeCall,
  type AssociationCall,
  type AttributeCall,
  type ClassInfo,
  type EnumCall,
  type RuntimeCall,
  type SerializeCall,
  type SkippedAttributes,
} from "./walker.js";

export interface InheritedDeclarations {
  superclasses?: readonly CallingClass[];
  declaring?: readonly CallingClass[];
  writtenStatics?: readonly string[];
  reflections?: readonly Reflection[];
  associating?: readonly AssociatingClass[];
  columnCalls?: readonly ColumnCall[];
  writtenMembers?: readonly string[];
  definedMembers?: readonly string[];
  writtenMemberTypes?: ReadonlyMap<string, string>;
  ancestors?: readonly SkippingAncestor[];
  skipTimeZoneConversionForAttributes?: SkippedAttributes;
  includedCalls?: readonly RuntimeCall[];
  calledAt?: ReadonlyMap<RuntimeCall, number>;
  constants?: ReadonlyMap<string, string | undefined>;
}

type SkipListKeys = "skipTimeZoneConversionForAttributes" | "mutatesInheritedList";
/** @noRailsEquivalent PERMANENT */
export type SkippingAncestor = Pick<ClassInfo, "name" | SkipListKeys>;

/** @noRailsEquivalent PERMANENT */
export type AssociatingClass = Pick<
  ClassInfo,
  "name" | "fileName" | "tableName" | "primaryKey" | "abstract"
> & {
  calls: readonly AssociationCall[];
};

/** @noRailsEquivalent PERMANENT */
export interface Reflection {
  fileName: string;
  className: string;
  call: AssociationCall;
}

/** @noRailsEquivalent PERMANENT */
export type ColumnCall = AliasAttributeCall | AttributeCall | EnumCall | SerializeCall;

function isColumnCall(call: RuntimeCall): call is ColumnCall {
  return ["aliasAttribute", "attribute", "enum", "serialize"].includes(call.kind);
}

/** @noRailsEquivalent PERMANENT */
export function columnOf(call: ColumnCall): string {
  return call.kind === "enum" ? call.attr : call.name;
}

function isReplaced(earlier: ColumnCall, call: ColumnCall): boolean {
  if (columnOf(earlier) !== columnOf(call)) return false;
  if (call.kind === "aliasAttribute") return earlier.kind === "aliasAttribute";
  return call.kind === "attribute" && earlier.kind !== "aliasAttribute";
}

/** @noRailsEquivalent PERMANENT */
export function applyColumnCalls(
  inherited: readonly ColumnCall[] = [],
  calls: readonly RuntimeCall[] = [],
): ColumnCall[] {
  return calls
    .filter(isColumnCall)
    .reduce<ColumnCall[]>(
      (applied, call) => [...applied.filter((c) => !isReplaced(c, call)), call],
      [...inherited],
    );
}

export function inheritDeclarations(
  inherited: InheritedDeclarations | undefined,
  info: ClassInfo,
): InheritedDeclarations {
  return {
    ancestors: [
      {
        name: info.name,
        skipTimeZoneConversionForAttributes: info.skipTimeZoneConversionForAttributes,
        mutatesInheritedList: info.mutatesInheritedList,
      },
      ...(inherited?.ancestors ?? []),
    ],
    associating: [
      {
        name: info.name,
        fileName: info.fileName,
        tableName: info.tableName,
        primaryKey: info.primaryKey,
        abstract: info.abstract,
        calls: info.calls.filter(isAssociationCall),
      },
      ...(inherited?.associating ?? []),
    ],
    columnCalls: applyColumnCalls(inherited?.columnCalls, info.calls),
    writtenMembers: [...(inherited?.writtenMembers ?? []), ...info.existingMembers],
    definedMembers: [...(inherited?.definedMembers ?? []), ...info.definedMembers],
    writtenMemberTypes: new Map([
      ...(inherited?.writtenMemberTypes ?? []),
      ...info.existingMemberTypes,
    ]),
    writtenStatics: [
      ...(inherited?.writtenStatics ?? []),
      ...info.existingStaticMembers,
      ...info.calls.flatMap((call) => (call.kind === "scope" ? [call.name] : [])),
    ],
    superclasses: [
      ...(inherited?.superclasses ?? []),
      {
        name: info.name,
        fileName: info.fileName,
        calls: info.calls.filter((call) => call.kind === "macro"),
        includedCalls: info.includedCalls,
        writtenInterfaces: info.writtenInterfaces,
        abstract: info.abstract,
      },
    ],
  };
}

/** @noRailsEquivalent PERMANENT */
export function isAssociationCall(call: ClassInfo["calls"][number]): call is AssociationCall {
  return ["hasMany", "hasAndBelongsToMany", "belongsTo", "hasOne"].includes(call.kind);
}

/** @noRailsEquivalent PERMANENT */
export function callsMacro(text: string, macros: ModelMacros | undefined): boolean {
  return [...(macros?.keys() ?? [])].some((name) => text.includes(`.${name}(`));
}

/** @noRailsEquivalent PERMANENT */
export function declaresInherited(text: string, macros: ModelMacros | undefined): boolean {
  return (
    /through|\binclude\(|skipTimeZoneConversionForAttributes/.test(text) || callsMacro(text, macros)
  );
}

/** @noRailsEquivalent PERMANENT */
export function declaresInheritedColumns(
  superKeys: ReadonlyMap<string, string>,
  textOf: (fileName: string) => string | undefined,
): boolean {
  return [...superKeys].some(
    ([key, superKey]) =>
      superKeys.has(superKey) &&
      [key, superKey].some((klass) =>
        /\b(aliasAttribute|attribute|serialize|enum|belongsTo)\(|\bprimaryKey\b/.test(
          textOf(klass.slice(0, klass.lastIndexOf("#"))) ?? "",
        ),
      ),
  );
}

export type DeclaringClasses = ReadonlyMap<string, InheritedDeclarations>;

export function declaringClasses(sf: ts.SourceFile, link?: Link): DeclaringClasses {
  const classes = new Map<string, InheritedDeclarations>();
  for (const info of walk(sf, { isModelClass: () => true, link })) {
    if (classes.has(info.name)) continue;
    const { fileName } = sf;
    const declared = {
      ...inheritDeclarations(undefined, info),
      includedCalls: info.includedCalls,
      calledAt: info.calledAt,
      constants: info.constants,
      reflections: info.calls
        .filter(isAssociationCall)
        .map((call) => ({ fileName, className: info.name, call })),
    };
    classes.set(
      info.name,
      /\.d\.[cm]?ts$/.test(sf.fileName) ? { ...declared, writtenStatics: [] } : declared,
    );
  }
  return classes;
}

export function inheritedDeclarations(
  superKeys: ReadonlyMap<string, string>,
  classesOf: (fileName: string) => DeclaringClasses | undefined,
  skipListWrites: ReadonlyMap<string, boolean> = new Map(),
  link?: Link,
  macros?: ModelMacros,
): Map<string, InheritedDeclarations> {
  const files = new Map<string, DeclaringClasses | undefined>();
  const chains = new Map<string, InheritedDeclarations>();
  const rewritten = (key: string): Pick<InheritedDeclarations, "ancestors"> => ({
    ancestors: [
      {
        name: superKeys.has(key) ? key.slice(key.lastIndexOf("#") + 1) : "ActiveRecord.Base",
        skipTimeZoneConversionForAttributes: dynamicSkippedAttributes(),
      },
    ],
  });
  const flagged = new Set(skipListWrites.keys());
  const declaredBy = (key: string): InheritedDeclarations | undefined => {
    const hash = key.lastIndexOf("#");
    const file = key.slice(0, hash);
    if (!files.has(file)) files.set(file, classesOf(file));
    return files.get(file)?.get(key.slice(hash + 1));
  };
  const listOf = (key: string): SkippedAttributes | undefined =>
    declaredBy(key)?.ancestors?.[0].skipTimeZoneConversionForAttributes;
  const constants = new Set([...superKeys.keys()].flatMap((key) => listOf(key)?.constants ?? []));
  const changed = new Set(link ? readChangedConstants(constants, link) : []);
  const flagOwner = (key: string | undefined): void => {
    for (; key !== undefined; key = superKeys.get(key)) {
      flagged.add(key);
      const list = listOf(key);
      for (const constant of list?.shares ?? []) changed.add(constant);
      if (list) return;
    }
  };
  for (const [key, mutated] of skipListWrites) if (mutated) flagOwner(key);
  for (const [key, superKey] of superKeys) {
    if (declaredBy(key)?.ancestors?.[0].mutatesInheritedList) flagOwner(superKey);
  }
  for (const key of superKeys.keys()) {
    if (listOf(key)?.constants?.some((constant) => changed.has(constant))) flagged.add(key);
  }
  const ownOf = (key: string): InheritedDeclarations | undefined => {
    const own = declaredBy(key);
    return flagged.has(key) ? { ...own, ...rewritten(key) } : own;
  };
  const registered = (own: InheritedDeclarations | undefined): CallingClass[] =>
    (own?.superclasses ?? []).map((klass) => ({
      ...klass,
      calls: klass.calls.filter((call) => call.kind === "macro" && macros?.has(call.name)),
    }));
  const isCalling = ({ calls, writtenInterfaces }: CallingClass): boolean =>
    calls.length + writtenInterfaces.length > 0;
  const chainOf = (key: string): InheritedDeclarations => {
    const cached = chains.get(key);
    if (cached) return cached;
    const superKey = superKeys.get(key);
    const root = superKey !== undefined && flagged.has(superKey) && !superKeys.has(superKey);
    const none: InheritedDeclarations = {
      ...(root && rewritten(superKey)),
    };
    chains.set(key, none);
    if (superKey === undefined || !superKeys.has(superKey)) return none;
    const above = chainOf(superKey);
    const own = ownOf(superKey) ?? none;
    const chain = {
      superclasses: [...(above.superclasses ?? []), ...registered(own)],
      writtenMembers: [...(above.writtenMembers ?? []), ...(own.writtenMembers ?? [])],
      definedMembers: [...(above.definedMembers ?? []), ...(own.definedMembers ?? [])],
      writtenMemberTypes: new Map([
        ...(above.writtenMemberTypes ?? []),
        ...(own.writtenMemberTypes ?? []),
      ]),
      writtenStatics: [...(above.writtenStatics ?? []), ...(own.writtenStatics ?? [])],
      reflections: [...(own.reflections ?? []), ...(above.reflections ?? [])],
      associating: [...(own.associating ?? []), ...(above.associating ?? [])],
      columnCalls: applyColumnCalls(above.columnCalls, own.columnCalls),
      ancestors: [...(own.ancestors ?? []), ...(above.ancestors ?? [])],
    };
    chains.set(key, chain);
    return chain;
  };
  const inherited = new Map<string, InheritedDeclarations>();
  for (const key of superKeys.keys()) {
    const chain = chainOf(key);
    const reflections = [...(ownOf(key)?.reflections ?? []), ...(chain.reflections ?? [])];
    const { ancestors = [], associating = [], columnCalls = [] } = chain;
    const skips = [...(ownOf(key)?.ancestors ?? []), ...ancestors].some(
      (klass) => klass.skipTimeZoneConversionForAttributes,
    );
    const list = listOf(key);
    const includedCalls = declaredBy(key)?.includedCalls ?? [];
    const constants = declaredBy(key)?.constants ?? new Map();
    const own = {
      ...(constants.size > 0 && { constants }),
      ...(includedCalls.length > 0 && { includedCalls, calledAt: declaredBy(key)?.calledAt }),
      ...((flagged.has(key) || list) && {
        skipTimeZoneConversionForAttributes: flagged.has(key) ? dynamicSkippedAttributes() : list,
      }),
    };
    const hasMacros = [...(chain.superclasses ?? []), ...registered(declaredBy(key))].some(
      isCalling,
    );
    const above = {
      reflections,
      ancestors,
      ...(associating.length > 0 && {
        associating,
        writtenMembers: chain.writtenMembers,
        definedMembers: chain.definedMembers,
        writtenMemberTypes: chain.writtenMemberTypes,
      }),
      ...(columnCalls.length > 0 && { columnCalls }),
      ...(hasMacros && {
        superclasses: chain.superclasses,
        declaring: registered(declaredBy(key)),
        writtenStatics: chain.writtenStatics,
      }),
    };
    if (
      reflections.length + associating.length > 0 ||
      includedCalls.length > 0 ||
      skips ||
      hasMacros
    )
      inherited.set(key, { ...above, ...own });
  }
  return inherited;
}
