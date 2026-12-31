import type * as ts from "./ts-ast.js";
import type { MacroCall, ModelMacros } from "./model-macros.js";
import type { Link } from "./module-links.js";
import {
  ANY_STATE_MACHINE,
  dynamicSkippedAttributes,
  readChangedConstants,
  walk,
  type AssociationCall,
  type ClassInfo,
  type RuntimeCall,
  type SkippedAttributes,
  type StateMachineCall,
  type WrittenStateMachine,
} from "./walker.js";

export interface InheritedStateMachines {
  machines: readonly StateMachineCall[];
  staticMembers: readonly string[];
  macros?: readonly MacroCall[];
  writtenStatics?: readonly string[];
  reflections?: readonly Reflection[];
  ancestors?: readonly SkippingAncestor[];
  skipTimeZoneConversionForAttributes?: SkippedAttributes;
  includedCalls?: readonly RuntimeCall[];
}

type SkipListKeys = "skipTimeZoneConversionForAttributes" | "mutatesInheritedList";
/** @noRailsEquivalent PERMANENT */
export type SkippingAncestor = Pick<ClassInfo, "name" | SkipListKeys>;

/** @noRailsEquivalent PERMANENT */
export interface Reflection {
  fileName: string;
  className: string;
  call: AssociationCall;
}

export function ownStateMachines(info: ClassInfo): StateMachineCall[] {
  const calls = info.calls.filter((call) => call.kind === "stateMachine");
  const unnamed = [...info.existingStateMachines.values()].filter(
    (line) => line.name !== ANY_STATE_MACHINE && !calls.some((call) => call.name === line.name),
  );
  return calls.map((call) => {
    if (!call.unread) return call;
    const line =
      call.name === ANY_STATE_MACHINE
        ? unnamed.shift()
        : info.existingStateMachines.get(call.name ?? "state");
    return line ? { ...call, ...line } : call;
  });
}

function writtenStateMachine(line: WrittenStateMachine): StateMachineCall {
  return {
    ...line,
    kind: "stateMachine",
    states: [],
    events: [],
    valuedStates: [],
    scopes: false,
    onThis: false,
  };
}

export function inheritStateMachines(
  inherited: InheritedStateMachines | undefined,
  info: ClassInfo,
): InheritedStateMachines {
  const own = ownStateMachines(info);
  const written = [...info.existingStateMachines.values()].filter(
    (line) => !own.some((call) => call.name === line.name),
  );
  return {
    machines: [...(inherited?.machines ?? []), ...own, ...written.map(writtenStateMachine)],
    staticMembers: [...(inherited?.staticMembers ?? []), ...info.existingStaticMembers],
    ancestors: [
      {
        name: info.name,
        skipTimeZoneConversionForAttributes: info.skipTimeZoneConversionForAttributes,
        mutatesInheritedList: info.mutatesInheritedList,
      },
      ...(inherited?.ancestors ?? []),
    ],
    writtenStatics: [
      ...(inherited?.writtenStatics ?? []),
      ...info.existingStaticMembers,
      ...info.calls.flatMap((call) => (call.kind === "scope" ? [call.name] : [])),
    ],
    macros: [...(inherited?.macros ?? []), ...info.calls.filter((call) => call.kind === "macro")],
  };
}

/** @noRailsEquivalent PERMANENT */
export function isAssociationCall(call: ClassInfo["calls"][number]): call is AssociationCall {
  return ["hasMany", "hasAndBelongsToMany", "belongsTo", "hasOne"].includes(call.kind);
}

/** @noRailsEquivalent PERMANENT */
export function declaresInherited(text: string, macros: ModelMacros | undefined): boolean {
  return (
    /stateMachine|through|\binclude\(|skipTimeZoneConversionForAttributes/.test(text) ||
    [...(macros?.keys() ?? [])].some((name) => text.includes(`.${name}(`))
  );
}

export type StateMachineClasses = ReadonlyMap<string, InheritedStateMachines>;

export function stateMachineClasses(sf: ts.SourceFile, link?: Link): StateMachineClasses {
  const classes = new Map<string, InheritedStateMachines>();
  for (const info of walk(sf, { isModelClass: () => true, link })) {
    if (classes.has(info.name)) continue;
    const { fileName } = sf;
    const declared = {
      ...inheritStateMachines(undefined, info),
      includedCalls: info.includedCalls,
      reflections: info.calls
        .filter(isAssociationCall)
        .map((call) => ({ fileName, className: info.name, call })),
    };
    classes.set(
      info.name,
      /\.d\.[cm]?ts$/.test(sf.fileName)
        ? { ...declared, staticMembers: [], writtenStatics: [] }
        : declared,
    );
  }
  return classes;
}

export function inheritedStateMachines(
  superKeys: ReadonlyMap<string, string>,
  classesOf: (fileName: string) => StateMachineClasses | undefined,
  skipListWrites: ReadonlyMap<string, boolean> = new Map(),
  link?: Link,
  macros?: ModelMacros,
): Map<string, InheritedStateMachines> {
  const files = new Map<string, StateMachineClasses | undefined>();
  const chains = new Map<string, InheritedStateMachines>();
  const rewritten = (key: string): Pick<InheritedStateMachines, "ancestors"> => ({
    ancestors: [
      {
        name: superKeys.has(key) ? key.slice(key.lastIndexOf("#") + 1) : "ActiveRecord.Base",
        skipTimeZoneConversionForAttributes: dynamicSkippedAttributes(),
      },
    ],
  });
  const flagged = new Set(skipListWrites.keys());
  const declaredBy = (key: string): InheritedStateMachines | undefined => {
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
  const ownOf = (key: string): InheritedStateMachines | undefined => {
    const own = declaredBy(key);
    return flagged.has(key) ? { machines: [], staticMembers: [], ...own, ...rewritten(key) } : own;
  };
  const registered = (own: InheritedStateMachines | undefined): MacroCall[] =>
    (own?.macros ?? []).filter(({ name }) => macros?.has(name));
  const chainOf = (key: string): InheritedStateMachines => {
    const cached = chains.get(key);
    if (cached) return cached;
    const superKey = superKeys.get(key);
    const root = superKey !== undefined && flagged.has(superKey) && !superKeys.has(superKey);
    const none: InheritedStateMachines = {
      machines: [],
      staticMembers: [],
      ...(root && rewritten(superKey)),
    };
    chains.set(key, none);
    if (superKey === undefined || !superKeys.has(superKey)) return none;
    const above = chainOf(superKey);
    const own = ownOf(superKey) ?? none;
    const chain = {
      machines: [...above.machines, ...own.machines],
      staticMembers: [...above.staticMembers, ...own.staticMembers],
      macros: [...(above.macros ?? []), ...registered(own)],
      writtenStatics: [...(above.writtenStatics ?? []), ...(own.writtenStatics ?? [])],
      reflections: [...(own.reflections ?? []), ...(above.reflections ?? [])],
      ancestors: [...(own.ancestors ?? []), ...(above.ancestors ?? [])],
    };
    chains.set(key, chain);
    return chain;
  };
  const inherited = new Map<string, InheritedStateMachines>();
  for (const key of superKeys.keys()) {
    const chain = chainOf(key);
    const reflections = [...(ownOf(key)?.reflections ?? []), ...(chain.reflections ?? [])];
    const { ancestors = [] } = chain;
    const skips = [...(ownOf(key)?.ancestors ?? []), ...ancestors].some(
      (klass) => klass.skipTimeZoneConversionForAttributes,
    );
    const list = listOf(key);
    const includedCalls = declaredBy(key)?.includedCalls ?? [];
    const own = {
      ...(includedCalls.length > 0 && { includedCalls }),
      ...((flagged.has(key) || list) && {
        skipTimeZoneConversionForAttributes: flagged.has(key) ? dynamicSkippedAttributes() : list,
      }),
    };
    const hasMacros = (chain.macros ?? []).length + registered(declaredBy(key)).length > 0;
    const { writtenStatics } = chain;
    const above = {
      reflections,
      ancestors,
      ...(hasMacros && { macros: chain.macros, writtenStatics }),
    };
    if (chain.machines.length > 0) inherited.set(key, { ...chain, reflections, ...own });
    else if (reflections.length > 0 || includedCalls.length > 0 || skips || hasMacros)
      inherited.set(key, { machines: [], staticMembers: [], ...above, ...own });
  }
  return inherited;
}
