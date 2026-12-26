import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { GuardConditions } from "./branch.js";
import type { Callable } from "./eval-helpers.js";
import type { Integrations } from "./integrations.js";
import type { Machine } from "./machine.js";
import type { MachineCollection } from "./machine-collection.js";
import type { Matcher } from "./matcher.js";
import type { MachineBlock, MachineOptions } from "./machine/configuration.js";

/** @noRailsEquivalent PERMANENT */
export type StateName = string | null;

/** @noRailsEquivalent PERMANENT */
export type RefusalReason = "noTransition" | "guard" | "halted" | "actionFailed" | "contended";

/** @noRailsEquivalent PERMANENT */
export interface IO {
  puts(...objects: unknown[]): unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface MachineClass {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  new (...args: any[]): object;
  readonly prototype: object;
  readonly name: string;
  readonly stateMachines: MachineCollection;
  stateMachine(name: string, options?: MachineOptions, block?: MachineBlock): Machine;
  stateMachine(name: string, block: MachineBlock): Machine;
  stateMachine(options: MachineOptions, block?: MachineBlock): Machine;
  stateMachine(block?: MachineBlock): Machine;
}

/** @noRailsEquivalent PERMANENT */
export type StateMatch = StateName | readonly StateName[] | Matcher;

/** @noRailsEquivalent PERMANENT */
export interface ExplicitRequirements {
  from?: StateMatch;
  to?: StateMatch;
  exceptFrom?: StateName | readonly StateName[];
  exceptTo?: StateName | readonly StateName[];
}

type ReservedKey =
  keyof ExplicitRequirements | keyof GuardConditions | "before" | "around" | "after" | "do";

/** @noRailsEquivalent PERMANENT */
export type ImplicitRequirements = { readonly [from: string]: StateMatch | undefined } & {
  readonly [K in ReservedKey]?: undefined;
};

/** @noRailsEquivalent PERMANENT */
export type TransitionRequirements =
  ExplicitRequirements | ImplicitRequirements | ReadonlyMap<StateMatch, StateMatch>;

/** @noRailsEquivalent PERMANENT */
export interface TransitionConditions extends GuardConditions {
  on?: unknown;
  before?: Callable | readonly Callable[];
  around?: Callable | readonly Callable[];
  after?: Callable | readonly Callable[];
}

/** @noRailsEquivalent PERMANENT */
export interface StateMachinesNamespace {
  readonly name: string;
  VERSION: string;
  Machine: typeof Machine;
  Integrations: typeof Integrations;
}

export const StateMachines = { name: "StateMachines" } as StateMachinesNamespace;
constSet(TopLevel, "StateMachines", StateMachines);
