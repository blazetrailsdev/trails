import type * as ts from "./ts-ast.js";
import {
  ANY_STATE_MACHINE,
  inheritAttributeList,
  walk,
  type AttributeList,
  type ClassInfo,
  type StateMachineCall,
  type WrittenStateMachine,
} from "./walker.js";

export interface InheritedStateMachines {
  machines: readonly StateMachineCall[];
  staticMembers: readonly string[];
  skipTimeZoneConversionForAttributes?: AttributeList;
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
    skipTimeZoneConversionForAttributes: inheritAttributeList(
      inherited?.skipTimeZoneConversionForAttributes,
      info.skipTimeZoneConversionForAttributes,
    ),
  };
}

export type StateMachineClasses = ReadonlyMap<string, InheritedStateMachines>;

export function stateMachineClasses(sf: ts.SourceFile): StateMachineClasses {
  const classes = new Map<string, InheritedStateMachines>();
  for (const info of walk(sf, { isModelClass: () => true })) {
    if (classes.has(info.name)) continue;
    const declared = inheritStateMachines(undefined, info);
    classes.set(
      info.name,
      /\.d\.[cm]?ts$/.test(sf.fileName) ? { ...declared, staticMembers: [] } : declared,
    );
  }
  return classes;
}

/** @noRailsEquivalent PERMANENT */
export const INHERITED_DECLARATION = /stateMachine|skipTimeZoneConversionForAttributes/;

export function inheritedStateMachines(
  superKeys: ReadonlyMap<string, string>,
  classesOf: (fileName: string) => StateMachineClasses | undefined,
): Map<string, InheritedStateMachines> {
  const files = new Map<string, StateMachineClasses | undefined>();
  const chains = new Map<string, InheritedStateMachines>();
  const chainOf = (key: string): InheritedStateMachines => {
    const cached = chains.get(key);
    if (cached) return cached;
    const none: InheritedStateMachines = { machines: [], staticMembers: [] };
    chains.set(key, none);
    const superKey = superKeys.get(key);
    if (superKey === undefined || !superKeys.has(superKey)) return none;
    const hash = superKey.lastIndexOf("#");
    const file = superKey.slice(0, hash);
    if (!files.has(file)) files.set(file, classesOf(file));
    const above = chainOf(superKey);
    const own = files.get(file)?.get(superKey.slice(hash + 1)) ?? none;
    const chain = {
      machines: [...above.machines, ...own.machines],
      staticMembers: [...above.staticMembers, ...own.staticMembers],
      skipTimeZoneConversionForAttributes: inheritAttributeList(
        above.skipTimeZoneConversionForAttributes,
        own.skipTimeZoneConversionForAttributes,
      ),
    };
    chains.set(key, chain);
    return chain;
  };
  const inherited = new Map<string, InheritedStateMachines>();
  for (const key of superKeys.keys()) {
    const chain = chainOf(key);
    if (chain.machines.length > 0 || chain.skipTimeZoneConversionForAttributes)
      inherited.set(key, chain);
  }
  return inherited;
}
