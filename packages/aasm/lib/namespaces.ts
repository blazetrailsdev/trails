import type { Base } from "./base.js";
import type { ConfigurationLogger } from "./configuration.js";
import type { Event } from "./core/event.js";
import type { Transition } from "./core/transition.js";
import type { Dsl } from "./dsl-helper.js";
import type { InstanceBase } from "./instance-base.js";

type AnyFunction = Function; // eslint-disable-line @typescript-eslint/no-unsafe-function-type

/** @noRailsEquivalent PERMANENT */
export type CallbackFunction<Record_ = object> = {
  call(record: Record_, ...args: unknown[]): unknown;
}["call"];

/** @noRailsEquivalent PERMANENT */
export type CallbackClass = new (...args: never[]) => { call(): unknown };

/** @noRailsEquivalent PERMANENT */
export type Callback<Record_ = object> =
  string | CallbackFunction<Record_> | CallbackClass | readonly Callback<Record_>[];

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
export type AASMBlock<Record_ extends object = object> = {
  call(aasm: Base<Record_>): unknown;
}["call"];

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
  aasm<T extends { readonly prototype: object }>(
    this: T,
    name: string,
    options: AASMOptions,
    block?: AASMBlock<T["prototype"]>,
  ): Base<T["prototype"]>;
  aasm<T extends { readonly prototype: object }>(
    this: T,
    name: string,
    block?: AASMBlock<T["prototype"]>,
  ): Base<T["prototype"]>;
  aasm<T extends { readonly prototype: object }>(
    this: T,
    options: AASMOptions,
    block?: AASMBlock<T["prototype"]>,
  ): Base<T["prototype"]>;
  aasm<T extends { readonly prototype: object }>(
    this: T,
    block?: AASMBlock<T["prototype"]>,
  ): Base<T["prototype"]>;
}

/** @noRailsEquivalent PERMANENT */
export interface StateOptions<Record_ = object> {
  initial?: boolean;
  display?: string;
  beforeEnter?: Callback<Record_>;
  enter?: Callback<Record_>;
  afterEnter?: Callback<Record_>;
  beforeExit?: Callback<Record_>;
  exit?: Callback<Record_>;
  afterExit?: Callback<Record_>;
  [option: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface GuardOptions<Record_ = object> {
  guard?: Callback<Record_>;
  guards?: Callback<Record_>;
  if?: Callback<Record_>;
  unless?: Callback<Record_>;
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
export interface EventOptions<Record_ = object>
  extends GuardOptions<Record_>, Partial<Record<EventCallbackName, Callback<Record_>>> {
  bindingEvent?: string;
  [option: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export type EventDsl<Record_> = Dsl<Omit<Event, "transitions">, EventCallbackName, Record_> & {
  transitions(
    definitions?: TransitionOptions<Record_> | null,
    block?: TransitionBlock<Record_> | null,
  ): ReturnType<Event["transitions"]>;
};

/** @noRailsEquivalent PERMANENT */
export type EventBlock<Record_ = object> = { call(event: EventDsl<Record_>): unknown }["call"];

/** @noRailsEquivalent PERMANENT */
export type TransitionCallbackName = "onTransition" | "guard" | "after" | "success";

/** @noRailsEquivalent PERMANENT */
export interface TransitionOptions<Record_ = object> extends GuardOptions<Record_> {
  from?: string | readonly string[] | null;
  to?: string | readonly string[] | null;
  after?: Callback<Record_>;
  success?: Callback<Record_>;
  onTransition?: Callback<Record_>;
  [option: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export type TransitionBlock<Record_ = object> = {
  call(transition: Dsl<Transition, TransitionCallbackName, Record_>): unknown;
}["call"];

/** @noRailsEquivalent PERMANENT */
export type InitialState<Record_ = object> = string | { call(record: Record_): string }["call"];
