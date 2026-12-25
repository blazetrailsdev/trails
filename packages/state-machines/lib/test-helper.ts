import { slice } from "@blazetrails/ruby-compat/hash";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import {
  camelized,
  rbFSend,
  rbInspect,
  rbObjIvarGet,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { rbObjMethods } from "@blazetrails/ruby-compat/method";
import { SpellChecker } from "@blazetrails/did-you-mean";
import { throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import { assert, expect } from "vitest";
import type { Branch } from "./branch.js";
import type { Callback, CallbackType } from "./callback.js";
import { InvalidParallelTransition, InvalidTransition } from "./error.js";
import type { Event } from "./event.js";
import { Machine } from "./machine.js";
import { LoopbackMatcher, type Matcher } from "./matcher.js";
import type { MachineClass, RefusalReason, StateName } from "./namespaces.js";
import { capitalized, symInspect } from "./sym-inspect.js";
import { Transition } from "./transition.js";

interface FiresEvents {
  fireEvents(...events: string[]): Promise<unknown>;
  fireEventsBang(...events: string[]): Promise<unknown>;
}

/** @noRailsEquivalent PERMANENT */
export interface AssertionOptions {
  machineName?: string;
  message?: string | null;
}

/** @noRailsEquivalent PERMANENT */
export interface TransitionCallbackOptions {
  on?: string;
  from?: StateName;
  to?: StateName;
  do?: unknown;
  if?: unknown;
  unless?: unknown;
}

type ErrorClass<E extends Error> = abstract new (...args: never) => E;

/** @noRailsEquivalent PERMANENT */
function _machinesOf(object: object): MachineClass["stateMachines"] | null {
  return (object.constructor as MachineClass).stateMachines ?? null;
}

export function assertSmState(
  object: object,
  expectedState: StateName,
  { machineName = "state", message = null }: AssertionOptions = {},
): void {
  const nameMethod = camelized(`${machineName}_name`);

  if (!(nameMethod in object)) {
    const availableMachines = [...(_machinesOf(object)?.keys() ?? [])];
    throw new ArgumentError(
      `No state machine '${machineName}' found. Available machines: ${symInspect(availableMachines)}`,
    );
  }

  const actual = (object as Record<string, StateName>)[nameMethod];
  const defaultMessage = `Expected ${rbInspect(object.constructor)}#${machineName} to be ${symInspect(expectedState)}, but was ${symInspect(actual)}`;
  _smAssert(_isSmSameState(expectedState, actual), message ?? defaultMessage);
}

export async function assertSmCanTransition(
  object: object,
  event: string,
  { machineName = "state", message = null }: AssertionOptions = {},
): Promise<void> {
  const canMethod = _smFindCanMethod(object, event, machineName);
  const defaultMessage = `Expected to be able to trigger event ${symInspect(event)} on ${machineName}, but ${canMethod} returned false`;
  _smAssert(await rbFSend(object, canMethod), message ?? defaultMessage);
}

export async function assertSmCannotTransition(
  object: object,
  event: string,
  { machineName = "state", message = null }: AssertionOptions = {},
): Promise<void> {
  const canMethod = _smFindCanMethod(object, event, machineName);
  const defaultMessage = `Expected not to be able to trigger event ${symInspect(event)} on ${machineName}, but ${canMethod} returned true`;
  _smRefute(await rbFSend(object, canMethod), message ?? defaultMessage);
}

export async function assertSmTransition(
  object: object,
  event: string,
  expectedState: StateName,
  { machineName = "state", message = null }: AssertionOptions = {},
): Promise<void> {
  await rbFSend(object, `${camelized(event)}Bang`);
  assertSmState(object, expectedState, { machineName, message });
}

export function assertSmStatesList(
  machine: Machine,
  expectedStates: readonly StateName[],
  message: string | null = null,
): void {
  const expected = expectedStates.map((state) => machine.states.get(state)?.name ?? state);
  let actual = [...machine.states].map((state) => state.name);
  if (!expectedStates.includes(null)) actual = actual.filter((name) => name !== null);

  const defaultMessage = `Expected states ${symInspect(expected)} but got ${symInspect(actual)}`;
  const byInspect = (a: StateName, b: StateName): number =>
    symInspect(a) < symInspect(b) ? -1 : symInspect(a) > symInspect(b) ? 1 : 0;
  _smAssertEqual(
    [...expected].sort(byInspect),
    [...actual].sort(byInspect),
    message ?? defaultMessage,
  );
}

export function refuteSmStateDefined(
  machine: Machine,
  state: StateName,
  message: string | null = null,
): void {
  const defaultMessage = `Expected state ${symInspect(state)} to not be defined in machine`;
  _smRefute(machine.states.get(state), message ?? defaultMessage);
}

export const assertSmStateNotDefined = refuteSmStateDefined;

export function assertSmInitialState(
  machine: Machine,
  expectedState: StateName,
  message: string | null = null,
): void {
  const state = machine.states.fetch(expectedState);
  const defaultMessage = `Expected state ${symInspect(state.name)} to be the initial state`;
  _smAssert(state.isInitial(), message ?? defaultMessage);
}

export function assertSmFinalState(
  machine: Machine,
  state: StateName,
  message: string | null = null,
): void {
  const found = machine.states.fetch(state);
  const defaultMessage = `Expected state ${symInspect(found.name)} to be final`;
  _smAssert(found.isFinal(), message ?? defaultMessage);
}

export function assertSmPossibleTransitions(
  machine: Machine,
  {
    from,
    expectedToStates,
    message = null,
  }: { from: StateName; expectedToStates: readonly StateName[]; message?: string | null },
): void {
  const fromName = machine.states.fetch(from).name;
  const names = [...machine.states].map((state) => state.name);
  const expected = [...new Set(expectedToStates.map((state) => machine.states.fetch(state).name))];

  const actual = [
    ...new Set(
      [...machine.events].flatMap((event) =>
        event.branches.flatMap((branch) => _smBranchTargets(branch, fromName, names)),
      ),
    ),
  ];

  const byDefinition = (a: StateName, b: StateName): number => names.indexOf(a) - names.indexOf(b);
  const defaultMessage = `Expected transitions from ${symInspect(fromName)} to ${symInspect(expected)} but got ${symInspect(actual)}`;
  _smAssertEqual(
    [...expected].sort(byDefinition),
    [...actual].sort(byDefinition),
    message ?? defaultMessage,
  );
}

export function refuteSmTransitionAllowed(
  machine: Machine,
  {
    from,
    to,
    on,
    message = null,
  }: { from: StateName; to: StateName; on: string; message?: string | null },
): void {
  const event = machine.events.fetch(on);
  const fromName = machine.states.fetch(from).name;
  const toName = machine.states.fetch(to).name;
  const names = [...machine.states].map((state) => state.name);
  const isAllowed = event.branches.some((branch) => {
    const targets = _smBranchTargets(branch, fromName, names);
    return targets.length === 1 && targets[0] === toName;
  });
  const defaultMessage = `Expected transition from ${symInspect(fromName)} to ${symInspect(toName)} on ${symInspect(event.name)} to not be allowed`;
  _smRefute(isAllowed, message ?? defaultMessage);
}

export const assertSmTransitionNotAllowed = refuteSmTransitionAllowed;

export async function assertSmEventTriggers(
  object: object,
  event: string,
  machineName = "state",
  message: string | null = null,
): Promise<void> {
  const machine = (object.constructor as MachineClass).stateMachine(machineName);
  const initialState = machine.read(object, "state");

  await rbFSend(object, `${camelized(event)}Bang`);
  const stateChanged = initialState !== machine.read(object, "state");
  const defaultMessage = `Expected event ${event} to trigger state change on ${machineName}`;
  _smAssert(stateChanged, message ?? defaultMessage);
}

export async function refuteSmEventTriggers(
  object: object,
  event: string,
  machineName = "state",
  message: string | null = null,
): Promise<void> {
  const machine = (object.constructor as MachineClass).stateMachine(machineName);
  const initialState = machine.read(object, "state");

  try {
    await rbFSend(object, `${camelized(event)}Bang`);
    const stateUnchanged = initialState === machine.read(object, "state");
    const defaultMessage = `Expected event ${event} to not trigger state change on ${machineName}`;
    _smAssert(stateUnchanged, message ?? defaultMessage);
  } catch (e) {
    if (!(e instanceof InvalidTransition)) throw e;
  }
}

export const assertSmEventNotTriggers = refuteSmEventTriggers;

export async function assertSmEventRaisesError<E extends Error>(
  object: object,
  event: string,
  errorClass: ErrorClass<E>,
  message: string | null = null,
): Promise<E> {
  const defaultMessage = `Expected event ${event} to raise ${rbInspect(errorClass)}`;
  let raised: unknown = null;
  try {
    await rbFSend(object, `${camelized(event)}Bang`);
  } catch (e) {
    if (throwDataP(e)) throw e;
    raised = e;
  }
  expect(raised, message ?? defaultMessage).toBeInstanceOf(errorClass);
  return raised as E;
}

export function assertSmCallbackExecuted(
  object: object,
  callbackName: string,
  message: string | null = null,
): void {
  const callbacksExecuted = (rbObjIvarGet(object, "@_sm_callbacks_executed") ?? []) as string[];
  const callbackWasExecuted = callbacksExecuted.includes(callbackName);
  const defaultMessage = `Expected callback ${callbackName} to be executed`;
  _smAssert(callbackWasExecuted, message ?? defaultMessage);
}

export function refuteSmCallbackExecuted(
  object: object,
  callbackName: string,
  message: string | null = null,
): void {
  const callbacksExecuted = (rbObjIvarGet(object, "@_sm_callbacks_executed") ?? []) as string[];
  const callbackWasExecuted = callbacksExecuted.includes(callbackName);
  const defaultMessage = `Expected callback ${callbackName} to not be executed`;
  _smRefute(callbackWasExecuted, message ?? defaultMessage);
}

export const assertSmCallbackNotExecuted = refuteSmCallbackExecuted;

export async function assertSmStatePersisted(
  record: object,
  expected: unknown,
  machineName = "state",
  message: string | null = null,
): Promise<void> {
  if (rbObjRespondTo(record, "reload")) await (record as { reload(): unknown }).reload();
  const actualState = (record as Record<string, unknown>)[machineName];
  const defaultMessage = `Expected persisted state ${String(expected)} for ${machineName} but got ${String(actualState)}`;
  _smAssertEqual(expected, actualState, message ?? defaultMessage);
}

export async function assertSmTriggersEvent(
  object: object,
  expectedEvents: string | readonly string[],
  options: AssertionOptions,
  block: () => unknown,
): Promise<void>;
export async function assertSmTriggersEvent(
  object: object,
  expectedEvents: string | readonly string[],
  block: () => unknown,
): Promise<void>;
export async function assertSmTriggersEvent(
  object: object,
  expectedEvents: string | readonly string[],
  ...rest: [AssertionOptions, () => unknown] | [() => unknown]
): Promise<void> {
  const [{ machineName = "state", message = null }, block] =
    rest.length === 1 ? [{}, rest[0]] : rest;
  const triggeredEvents: string[] = [];
  const machine = _machinesOf(object)?.get(machineName) ?? null;

  if (machine === null) throw new ArgumentError(`No state machine found for ${machineName}`);

  const expected = [expectedEvents].flat().map((event) => machine.events.fetch(event).name);

  const [tempCallback] = [
    machine.beforeTransition((_obj: object, transition: Transition) => {
      if (transition.event !== null) triggeredEvents.push(transition.event);
    }),
  ].flat() as Callback[];

  try {
    await block();

    const missingEvents = expected.filter((event) => !triggeredEvents.includes(event));
    const extraEvents = triggeredEvents.filter((event) => !expected.includes(event));

    if (!(missingEvents.length === 0 && extraEvents.length === 0)) {
      let defaultMessage = `Expected events ${symInspect(expected)} to be triggered, but got ${symInspect(triggeredEvents)}`;
      if (missingEvents.length > 0) defaultMessage += `. Missing: ${symInspect(missingEvents)}`;
      if (extraEvents.length > 0) defaultMessage += `. Extra: ${symInspect(extraEvents)}`;

      _smFlunk(message ?? defaultMessage);
    }
  } finally {
    machine.callbacks.before = machine.callbacks.before.filter(
      (callback) => callback !== tempCallback,
    );
  }
}

export function assertBeforeTransition(
  machineOrClass: Machine | object,
  options: TransitionCallbackOptions = {},
  message: string | null = null,
): void {
  _assertTransitionCallback("before", machineOrClass, options, message);
}

export function assertAfterTransition(
  machineOrClass: Machine | object,
  options: TransitionCallbackOptions = {},
  message: string | null = null,
): void {
  _assertTransitionCallback("after", machineOrClass, options, message);
}

export async function assertSmSyncExecution(
  object: object,
  event: string,
  expectedState: unknown,
  machineName = "state",
  message: string | null = null,
): Promise<void> {
  const initialState = (object as Record<string, unknown>)[machineName];
  const result = await rbFSend(object, `${camelized(event)}Bang`);
  const finalState = (object as Record<string, unknown>)[machineName];

  const stateChanged = initialState !== finalState;
  const correctFinalState = _isSmSameState(expectedState, finalState);

  const defaultMessage = `Expected sync execution of '${event}' to change ${machineName} from '${String(initialState)}' to '${String(expectedState)}', but got '${String(finalState)}'`;

  _smAssert(
    result,
    `Event ${event} should return the performed transition on success, but returned ${symInspect(result)}`,
  );
  _smAssert(stateChanged, `State should change from ${String(initialState)}`);
  _smAssert(correctFinalState, message ?? defaultMessage);
}

export async function assertSmImmediateExecution(
  object: object,
  event: string,
  machineName = "state",
  message: string | null = null,
): Promise<void> {
  const initialState = (object as Record<string, unknown>)[machineName];
  const result = await rbFSend(object, `${camelized(event)}Bang`);
  const finalState = (object as Record<string, unknown>)[machineName];

  const defaultMessage = `Expected immediate execution of '${event}' to return the performed transition, but it returned ${rbInspect((result as object | null)?.constructor ?? null)}`;
  _smAssert(
    initialState !== finalState,
    message ?? `Event ${event} should change ${machineName} before returning`,
  );
  _smAssert(result instanceof Transition, message ?? defaultMessage);
}

export const REFUSAL_REASONS: readonly RefusalReason[] = Object.freeze([
  "noTransition",
  "guard",
  "halted",
  "actionFailed",
  "contended",
] as const);

export async function assertSmRefused(
  object: object,
  event: string,
  reason: RefusalReason | AssertionOptions | null = null,
  options: AssertionOptions = {},
): Promise<RefusalReason | null> {
  if (reason !== null && typeof reason === "object") {
    options = reason;
    reason = null;
  }
  const { machineName = "state", message = null } = options;

  if (reason !== null) _smValidateRefusalReason(reason);
  const [machine, eventObj] = _smFindEvent(object, event, machineName);
  const stateBefore = machine.read(object, "state");
  const result = await rbFSend(object, camelized(eventObj.qualifiedName));
  const stateAfter = machine.read(object, "state");
  const actual = eventObj.refusal(object);

  if (result !== false) {
    const outcome =
      result instanceof Transition
        ? `it transitioned ${symInspect(result.fromName)} -> ${symInspect(result.toName)}`
        : `it returned ${symInspect(result)}`;
    _smFlunk(
      message ??
        `Expected ${symInspect(eventObj.qualifiedName)} on ${machine.name} to be refused, but ${outcome}`,
    );
  }

  _smAssert(
    stateBefore === stateAfter,
    message ??
      `Expected a refused ${symInspect(eventObj.qualifiedName)} to leave ${machine.name} at ${rbInspect(stateBefore)}, but it became ${rbInspect(stateAfter)}`,
  );

  if (reason !== null) {
    _smAssertEqual(
      reason,
      actual,
      message ??
        `Expected ${symInspect(eventObj.qualifiedName)} on ${machine.name} to be refused for ${symInspect(reason)}, but was refused for ${symInspect(actual)}`,
    );
  }

  return actual;
}

export function assertSmRefusal(
  object: object,
  event: string,
  expectedReason: RefusalReason,
  { machineName = "state", message = null }: AssertionOptions = {},
): RefusalReason | null {
  _smValidateRefusalReason(expectedReason);
  const [machine, eventObj] = _smFindEvent(object, event, machineName);
  const actual = eventObj.refusal(object);

  const defaultMessage = `Expected the last ${symInspect(eventObj.qualifiedName)} on ${machine.name} to be refused for ${symInspect(expectedReason)}, but ${actual !== null ? `it was refused for ${symInspect(actual)}` : "no refusal was recorded"}`;
  _smAssertEqual(expectedReason, actual, message ?? defaultMessage);

  return actual;
}

export function refuteSmRefusal(
  object: object,
  event: string,
  { machineName = "state", message = null }: AssertionOptions = {},
): void {
  const [machine, eventObj] = _smFindEvent(object, event, machineName);
  const actual = eventObj.refusal(object);

  const defaultMessage = `Expected no refusal for the last ${symInspect(eventObj.qualifiedName)} on ${machine.name}, but it was refused for ${symInspect(actual)}`;
  _smAssertNil(actual, message ?? defaultMessage);
}

export const assertSmNoRefusal = refuteSmRefusal;

export async function assertSmRaisesRefusal(
  object: object,
  event: string,
  expectedReason: RefusalReason,
  { machineName = "state", message = null }: AssertionOptions = {},
): Promise<InvalidTransition> {
  _smValidateRefusalReason(expectedReason);
  const [machine, eventObj] = _smFindEvent(object, event, machineName);
  const bangMethod = `${camelized(eventObj.qualifiedName)}Bang`;

  const error = await _smCaptureError(InvalidTransition, () => rbFSend(object, bangMethod));

  if (error === null) {
    _smFlunk(
      message ??
        `Expected ${bangMethod} on ${machine.name} to raise StateMachines::InvalidTransition, but nothing was raised`,
    );
  }

  _smAssertEqual(
    expectedReason,
    error.reason,
    message ??
      `Expected ${bangMethod} on ${machine.name} to be refused for ${symInspect(expectedReason)}, but was refused for ${symInspect(error.reason)}`,
  );

  return error;
}

export async function assertSmParallelRefused(
  object: object,
  events: string | readonly string[],
  expectedReasons: Record<string, RefusalReason>,
  { message = null }: { message?: string | null } = {},
): Promise<InvalidParallelTransition> {
  if (expectedReasons === null || typeof expectedReasons !== "object") {
    throw new ArgumentError(
      `Expected reasons must be a Hash of event => reason, got ${symInspect(expectedReasons)}`,
    );
  }

  for (const reason of Object.values(expectedReasons)) _smValidateRefusalReason(reason);
  const names = [events].flat();
  const list = names.map((name) => symInspect(name)).join(", ");

  const result = await (object as FiresEvents).fireEvents(...names);
  if (result !== false) {
    _smFlunk(
      message ??
        `Expected fireEvents(${list}) to be refused, but it returned ${symInspect(result)}`,
    );
  }

  const error = await _smCaptureError(InvalidParallelTransition, () =>
    (object as FiresEvents).fireEventsBang(...names),
  );
  if (error === null) {
    _smFlunk(
      message ??
        `Expected fireEventsBang(${list}) to raise StateMachines::InvalidParallelTransition, but nothing was raised`,
    );
  }

  _smAssertEqual(
    expectedReasons,
    error.reasons,
    message ??
      `Expected fireEventsBang(${list}) to be refused for ${symInspect(expectedReasons)}, but was refused for ${symInspect(error.reasons)}`,
  );

  return error;
}

export const expectToTriggerEvent = assertSmTriggersEvent;
export const haveTriggeredEvent = assertSmTriggersEvent;
export const expectToBeRefused = assertSmRefused;
export const expectRefusal = assertSmRefusal;
export const expectNoRefusal = refuteSmRefusal;
export const expectToRaiseRefusal = assertSmRaisesRefusal;
export const expectParallelRefused = assertSmParallelRefused;

/** @internal */
export function _isSmSameState(expected: unknown, actual: unknown): boolean {
  return expected == null || actual == null
    ? expected == null && actual == null
    : String(expected) === String(actual);
}

/** @internal */
export function _smFindEvent(object: object, event: string, machineName: string): [Machine, Event] {
  const machines = _machinesOf(object);
  const machine = machines?.get(machineName) ?? null;
  if (machine === null) {
    const available = [...(machines?.keys() ?? [])];
    throw new ArgumentError(
      `No state machine '${machineName}' found. Available machines: ${symInspect(available)}`,
    );
  }

  const eventObj = machine.events.get(event) ?? machine.events.get(event, "qualifiedName");
  if (eventObj !== null) return [machine, eventObj];

  throw new ArgumentError(
    `No event ${symInspect(event)} found on machine ${symInspect(machineName)}. Available events: ${symInspect([...machine.events].map((candidate) => candidate.qualifiedName))}`,
  );
}

/** @internal */
export function _smValidateRefusalReason(reason: RefusalReason): void {
  if (REFUSAL_REASONS.includes(reason)) return;

  const suggestion = new SpellChecker({ dictionary: REFUSAL_REASONS }).correct(reason)[0] ?? null;
  const hint = suggestion !== null ? ` Did you mean ${symInspect(suggestion)}?` : "";
  throw new ArgumentError(
    `Unknown refusal reason ${symInspect(reason)}.${hint} Valid reasons: ${symInspect(REFUSAL_REASONS)}`,
  );
}

/** @internal */
export async function _smCaptureError<E extends Error>(
  errorClass: ErrorClass<E>,
  block: () => unknown,
): Promise<E | null> {
  try {
    await block();
    return null;
  } catch (e) {
    if (e instanceof errorClass) return e;
    throw e;
  }
}

/** @internal */
export function _smFindCanMethod(object: object, event: string, machineName: string): string {
  const possibleMethods = [event, `${event}_${machineName}`].map(
    (name) => `can${capitalized(camelized(name))}`,
  );

  const canMethod = possibleMethods.find((method) => rbObjRespondTo(object, method));
  if (canMethod !== undefined) return canMethod;

  const availableMethods = rbObjMethods(object)
    .filter((method) => /^can[A-Z]/.test(method))
    .sort();
  throw new ArgumentError(
    `No transition method found for event ${symInspect(event)} on machine ${symInspect(machineName)}. Available methods: ${symInspect(availableMethods.slice(0, 10))}`,
  );
}

/** @internal */
export function _smAssert(condition: unknown, message: string): void {
  expect(condition != null && condition !== false, message).toBe(true);
}

/** @internal */
export function _smRefute(condition: unknown, message: string): void {
  expect(condition == null || condition === false, message).toBe(true);
}

/**
 * @internal
 * @missingRailsArgs expect — PERMANENT
 */
export function _smAssertEqual(expected: unknown, actual: unknown, message: string): void {
  expect(actual, message).toEqual(expected);
}

/**
 * @internal
 * @missingRailsArgs expect — PERMANENT
 */
export function _smAssertNil(value: unknown, message: string): void {
  expect(value, message).toBeNull();
}

/** @internal */
export function _smFlunk(message: string): never {
  return assert.fail(message);
}

/** @internal */
export function _smBranchTargets(
  branch: Branch,
  from: StateName,
  names: readonly StateName[],
): StateName[] {
  const requirement = branch.stateRequirements.find((candidate) => candidate.from.matches(from));
  if (requirement === undefined) return [];

  return requirement.to instanceof LoopbackMatcher
    ? [from]
    : (requirement.to.filter([...new Set([from, ...names])]) as StateName[]).slice(0, 1);
}

/** @internal */
export function _smAssertEmpty(collection: Iterable<unknown>, message: string): void {
  expect([...collection], message).toEqual([]);
}

/** @internal */
export function _smRefuteEmpty(collection: Iterable<unknown>, message: string): void {
  expect([...collection], message).not.toEqual([]);
}

/** @internal */
export function _isSmStateRequirementMatches(
  requirement: { from: Matcher; to: Matcher },
  states: { from?: StateName; to?: StateName },
): boolean {
  const loopback = requirement.to instanceof LoopbackMatcher;
  const from = "from" in states ? states.from : states.to;
  if (("from" in states || loopback) && !requirement.from.matches(from)) return false;

  return !("to" in states) || requirement.to.matches(states.to, { from });
}

/** @internal */
export function _isSmIncludesCallables(defined: unknown, expected: unknown): boolean {
  const candidates = defined == null ? [] : [defined].flat();
  return (expected == null ? [] : [expected].flat()).every((wanted) =>
    candidates.some((candidate) => candidate === wanted),
  );
}

/** @internal */
export function _assertTransitionCallback(
  callbackType: "before" | "after",
  machineOrClass: Machine | object,
  options: TransitionCallbackOptions,
  message: string | null,
): void {
  const machine =
    machineOrClass instanceof Machine
      ? machineOrClass
      : ((machineOrClass as MachineClass).stateMachine() ?? null);
  if (machine === null) throw new ArgumentError("No state machine found");

  const branchTypes: CallbackType[] = callbackType === "before" ? ["before", "around"] : ["after"];
  const candidates: [Callback, Branch][] = (machine.callbacks[callbackType] ?? []).map(
    (callback) => [callback, callback.branch],
  );
  for (const event of machine.events) {
    for (const branch of event.branches) {
      for (const callback of branch.callbacks) {
        if (branchTypes.includes(callback.type)) candidates.push([callback, branch]);
      }
    }
  }

  const expectedEvent = "on" in options ? machine.events.fetch(options.on!).name : null;
  const states: { from?: StateName; to?: StateName } = Object.fromEntries(
    Object.entries(slice(options as Record<string, unknown>, "from", "to")).map(([key, state]) => [
      key,
      machine.states.fetch(state).name,
    ]),
  );
  const expectedMethod = options.do;
  const expectedIf = options.if;
  const expectedUnless = options.unless;

  const matchingCallback = candidates.find(([callback, branch]) => {
    if ("on" in options && !branch.eventRequirement.matches(expectedEvent)) return false;

    if (
      Object.keys(states).length > 0 &&
      !branch.stateRequirements.some((requirement) =>
        _isSmStateRequirementMatches(requirement, states),
      )
    ) {
      return false;
    }

    if ("do" in options && !_isSmIncludesCallables(callback.callables, expectedMethod))
      return false;

    if ("if" in options && !_isSmIncludesCallables(branch.ifCondition, expectedIf)) return false;

    if ("unless" in options && !_isSmIncludesCallables(branch.unlessCondition, expectedUnless)) {
      return false;
    }

    return true;
  });

  if (matchingCallback !== undefined) return;

  const expectedParts: string[] = [];
  if ("on" in options) expectedParts.push(`on: ${symInspect(expectedEvent)}`);
  if ("from" in options) expectedParts.push(`from: ${symInspect(states.from)}`);
  if ("to" in options) expectedParts.push(`to: ${symInspect(states.to)}`);
  if ("do" in options) expectedParts.push(`do: ${symInspect(expectedMethod)}`);
  if ("if" in options) expectedParts.push(`if: ${symInspect(expectedIf)}`);
  if ("unless" in options) expectedParts.push(`unless: ${symInspect(expectedUnless)}`);

  const defaultMessage = `Expected ${callbackType}Transition callback with ${expectedParts.join(", ")} to be defined, but it was not found`;
  _smFlunk(message ?? defaultMessage);
}
