import type { Base } from "./base.js";
import type { ConfigurationLogger } from "./configuration.js";
import type { Event } from "./core/event.js";
import type { Transition } from "./core/transition.js";
import type { Dsl } from "./dsl-helper.js";
import type { InstanceBase } from "./instance-base.js";

type AnyFunction = Function; // eslint-disable-line @typescript-eslint/no-unsafe-function-type

/** @noRailsEquivalent PERMANENT */
export type CallbackFunction = {
  call(record: object, ...args: unknown[]): unknown;
}["call"];

/** @noRailsEquivalent PERMANENT */
export type CallbackClass = new (...args: never[]) => { call(): unknown };

/** @noRailsEquivalent PERMANENT */
export type Callback = string | CallbackFunction | CallbackClass | readonly Callback[];

/** @noRailsEquivalent PERMANENT */
export interface AASMRecord {
  constructor: AnyFunction;
  aasm(name?: string): InstanceBase;
  aasmReadState(name?: string): string | null;
  aasmWriteState(state: string, name?: string): boolean | Promise<boolean | undefined>;
  /** @returnsUnknown PERMANENT */
  aasmWriteStateWithoutPersistence(state: string, name?: string): unknown;
  /** @returnsUnknown PERMANENT */
  aasmEventFired?(event: string, oldState: string, newState: string | null): unknown;
  /** @returnsUnknown PERMANENT */
  aasmEventFailed?(event: string, oldState: string): unknown;
}

/** @noRailsEquivalent PERMANENT */
export type AASMBlock = (aasm: Base) => unknown;

/** @noRailsEquivalent PERMANENT */
export interface AASMOptions {
  column?: string;
  whinyTransitions?: boolean;
  createScopes?: boolean;
  whinyPersistence?: boolean;
  skipValidationOnSave?: boolean;
  useTransactions?: boolean;
  requiresNewTransaction?: boolean;
  requiresLock?: boolean | string;
  timestamps?: boolean;
  noDirectAssignment?: boolean;
  withKlass?: typeof Base;
  enum?: boolean | string | null;
  namespace?: boolean | string;
  logger?: ConfigurationLogger;
}

/** @noRailsEquivalent PERMANENT */
export interface AASMClass extends AnyFunction {
  readonly prototype: object;
  aasm(name: string, options: AASMOptions, block?: AASMBlock): Base;
  aasm(name: string, block?: AASMBlock): Base;
  aasm(options: AASMOptions, block?: AASMBlock): Base;
  aasm(block?: AASMBlock): Base;
}

/** @noRailsEquivalent PERMANENT */
export interface StateOptions {
  initial?: boolean;
  display?: string;
  beforeEnter?: Callback;
  enter?: Callback;
  afterEnter?: Callback;
  beforeExit?: Callback;
  exit?: Callback;
  afterExit?: Callback;
  [option: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface GuardOptions {
  guard?: Callback;
  guards?: Callback;
  if?: Callback;
  unless?: Callback;
}

/** @noRailsEquivalent PERMANENT */
export type EventCallbackName =
  | "after"
  | "afterCommit"
  | "afterTransaction"
  | "before"
  | "beforeTransaction"
  | "ensure"
  | "error"
  | "beforeSuccess"
  | "success";

/** @noRailsEquivalent PERMANENT */
export interface EventOptions extends GuardOptions, Partial<Record<EventCallbackName, Callback>> {
  bindingEvent?: string;
  [option: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export type EventBlock = (event: Dsl<Event, EventCallbackName>) => unknown;

/** @noRailsEquivalent PERMANENT */
export type TransitionCallbackName = "onTransition" | "guard" | "after" | "success";

/** @noRailsEquivalent PERMANENT */
export interface TransitionOptions extends GuardOptions {
  from?: string | readonly string[] | null;
  to?: string | readonly string[] | null;
  after?: Callback;
  success?: Callback;
  onTransition?: Callback;
  [option: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export type TransitionBlock = (transition: Dsl<Transition, TransitionCallbackName>) => unknown;

/** @noRailsEquivalent PERMANENT */
export type InitialState = string | { call(record: object): string }["call"];
