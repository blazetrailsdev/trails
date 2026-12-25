import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { isPlainHash, rbInspect, rbModToS, rtest } from "@blazetrails/ruby-compat/object";
import type { Callback } from "./callback.js";
import { EvalHelpers, type Callable } from "./eval-helpers.js";
import type { Event } from "./event.js";
import { AllMatcher, BlacklistMatcher, Matcher, WhitelistMatcher } from "./matcher.js";
import type { IO, MachineClass, StateName } from "./namespaces.js";
import { OptionsValidator } from "./options-validator.js";

const GUARD_TYPES = [
  "ifState",
  "unlessState",
  "ifAllStates",
  "unlessAllStates",
  "ifAnyState",
  "unlessAnyState",
] as const;

/** @noRailsEquivalent PERMANENT */
export type GuardType = (typeof GUARD_TYPES)[number];

/** @noRailsEquivalent PERMANENT */
export type StateGuard = Record<string, StateName>;

/** @noRailsEquivalent PERMANENT */
export interface StateRequirement {
  from: Matcher;
  to: Matcher;
}

/** @noRailsEquivalent PERMANENT */
export interface Match extends StateRequirement {
  on: Matcher;
}

/** @noRailsEquivalent PERMANENT */
export interface Query {
  from?: StateName;
  to?: StateName;
  on?: string;
  guard?: boolean;
}

/** @noRailsEquivalent PERMANENT */
export interface GuardConditions {
  if?: Callable | readonly Callable[] | null;
  unless?: Callable | readonly Callable[] | null;
  ifState?: StateGuard | null;
  unlessState?: StateGuard | null;
  ifAllStates?: StateGuard | null;
  unlessAllStates?: StateGuard | null;
  ifAnyState?: StateGuard | null;
  unlessAnyState?: StateGuard | null;
}

/** @noRailsEquivalent PERMANENT */
export interface BranchConditions extends GuardConditions {
  on?: unknown;
  exceptOn?: unknown;
  callbacks?: readonly Callback[];
}

/** @noRailsEquivalent PERMANENT */
export type Requirements = object;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function requirementEntries(options: Requirements): Map<unknown, unknown> {
  return options instanceof Map ? new Map(options) : new Map(Object.entries(options));
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export const GUARD_KEYS: readonly string[] = ["if", "unless", ...GUARD_TYPES];

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function splitConditions<T extends object>(
  options: Requirements,
  conditions: T | null,
  keys: readonly string[],
): [Map<unknown, unknown>, T] {
  const requirements = requirementEntries(options);
  const given: Record<string, unknown> = {};
  if (!(options instanceof Map)) {
    for (const key of keys) {
      if (!requirements.has(key)) continue;
      given[key] = requirements.get(key);
      requirements.delete(key);
    }
  }
  return [requirements, { ...given, ...conditions } as T];
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Branch extends Included<typeof EvalHelpers> {}

export class Branch {
  readonly ifCondition: GuardConditions["if"];
  readonly unlessCondition: GuardConditions["unless"];
  readonly ifStateCondition: StateGuard | null;
  readonly unlessStateCondition: StateGuard | null;
  readonly ifAllStatesCondition: StateGuard | null;
  readonly unlessAllStatesCondition: StateGuard | null;
  readonly ifAnyStateCondition: StateGuard | null;
  readonly unlessAnyStateCondition: StateGuard | null;
  readonly stateGuards: Readonly<Partial<Record<GuardType, StateGuard>>>;
  readonly eventRequirement: Matcher;
  readonly stateRequirements: readonly StateRequirement[];
  readonly knownStates: readonly StateName[];
  readonly callbacks: readonly Callback[];

  static optionsWithCallbacks(
    options: BranchConditions,
    callbacks: readonly Callback[],
  ): BranchConditions {
    return { ...options, callbacks };
  }

  constructor(options: Requirements = {}, conditions: BranchConditions | null = null) {
    const [requirements, given] =
      conditions === null
        ? splitConditions<BranchConditions>(options, null, [...GUARD_KEYS, "on", "exceptOn"])
        : [requirementEntries(options), conditions];
    options = given;
    this.callbacks = Object.freeze([...(given.callbacks ?? [])]);

    this.ifCondition = given.if ?? null;
    this.unlessCondition = given.unless ?? null;

    this.ifStateCondition = this.buildStateGuard(options, "ifState");
    this.unlessStateCondition = this.buildStateGuard(options, "unlessState");
    this.ifAllStatesCondition = this.buildStateGuard(options, "ifAllStates");
    this.unlessAllStatesCondition = this.buildStateGuard(options, "unlessAllStates");
    this.ifAnyStateCondition = this.buildStateGuard(options, "ifAnyState");
    this.unlessAnyStateCondition = this.buildStateGuard(options, "unlessAnyState");

    this.stateGuards = Object.freeze(
      Object.fromEntries(
        Object.entries({
          ifState: this.ifStateCondition,
          unlessState: this.unlessStateCondition,
          ifAllStates: this.ifAllStatesCondition,
          unlessAllStates: this.unlessAllStatesCondition,
          ifAnyState: this.ifAnyStateCondition,
          unlessAnyState: this.unlessAnyStateCondition,
        }).filter(([, guard]) => guard !== null),
      ),
    );

    options = requirementEntries(given);
    this.eventRequirement = this.buildMatcher(options as Map<unknown, unknown>, "on", "exceptOn");
    options = requirements;

    if (
      [...requirements.keys()].every((key) =>
        ["from", "to", "exceptFrom", "exceptTo"].includes(key as string),
      )
    ) {
      this.stateRequirements = [
        {
          from: this.buildMatcher(options as Map<unknown, unknown>, "from", "exceptFrom"),
          to: this.buildMatcher(options as Map<unknown, unknown>, "to", "exceptTo"),
        },
      ];
    } else {
      this.stateRequirements = [...requirements].map(([from, to]) => ({
        from: from instanceof Matcher ? from : new WhitelistMatcher(from),
        to: to instanceof Matcher ? to : new WhitelistMatcher(to),
      }));
    }

    const knownStates = new Set<unknown>();
    for (const stateRequirement of this.stateRequirements) {
      for (const option of ["from", "to"] as const) {
        for (const value of stateRequirement[option].values) knownStates.add(value);
      }
    }
    this.knownStates = [...knownStates] as StateName[];
  }

  async matches(object: object, query: Query = {}): Promise<boolean> {
    return (await this.match(object, query)) !== null;
  }

  async match(
    object: object,
    query: Query | null = {},
    eventArgs: readonly unknown[] = [],
  ): Promise<Match | null> {
    query ??= {};
    OptionsValidator.assertValidKeysBang(query, "from", "to", "on", "guard");

    const match = this.matchQuery(query);
    if (match === null || !(await this.matchesConditions(object, query, eventArgs))) return null;
    return match;
  }

  draw(
    graph: unknown,
    event: Event,
    validStates: readonly StateName[],
    io: IO | undefined = undefined,
  ): unknown {
    return event.machine.renderer.drawBranch(this, graph, event, validStates, io);
  }

  /** @internal */
  protected buildMatcher(
    options: Map<unknown, unknown>,
    whitelistOption: string,
    blacklistOption: string,
  ): Matcher {
    OptionsValidator.assertExclusiveKeysBang(options, whitelistOption, blacklistOption);

    if (options.has(whitelistOption)) {
      const value = options.get(whitelistOption);
      return value instanceof Matcher ? value : new WhitelistMatcher(value);
    } else if (options.has(blacklistOption)) {
      const value = options.get(blacklistOption);
      if (value instanceof Matcher) {
        throw new ArgumentError(
          `:${blacklistOption} option cannot use matchers; use :${whitelistOption} instead`,
        );
      }
      return new BlacklistMatcher(value);
    } else {
      return AllMatcher.instance();
    }
  }

  /** @internal */
  protected buildStateGuard(options: BranchConditions, option: GuardType): StateGuard | null {
    const conditions = options[option] as unknown;
    if (conditions == null) return null;

    if (!isPlainHash(conditions) || Object.keys(conditions).length === 0) {
      throw new ArgumentError(
        `:${option} must be a non-empty Hash of state machine name => state name, got ${rbInspect(conditions)}`,
      );
    }

    return Object.freeze({ ...conditions }) as StateGuard;
  }

  /** @internal */
  protected matchQuery(query: Query): Match | null {
    if (!this.matchEvent(query)) return null;
    const stateRequirement = this.matchStates(query);
    return stateRequirement === null ? null : { ...stateRequirement, on: this.eventRequirement };
  }

  /** @internal */
  protected matchEvent(query: Query): boolean {
    return this.matchesRequirement(query, "on", this.eventRequirement);
  }

  /** @internal */
  protected matchStates(query: Query): StateRequirement | null {
    return (
      this.stateRequirements.find((stateRequirement) =>
        (["from", "to"] as const).every((option) =>
          this.matchesRequirement(query, option, stateRequirement[option]),
        ),
      ) ?? null
    );
  }

  /** @internal */
  protected matchesRequirement(
    query: Query,
    option: "from" | "to" | "on",
    requirement: Matcher,
  ): boolean {
    return !Object.hasOwn(query, option) || requirement.matches(query[option], query);
  }

  /** @internal */
  protected async matchesConditions(
    object: object,
    query: Query,
    eventArgs: readonly unknown[] = [],
  ): Promise<boolean> {
    if (query.guard === false) return true;

    let ifPasses = true;
    for (const condition of _callables(this.ifCondition)) {
      if (rtest(await this.evaluateMethodWithEventArgs(object, condition, eventArgs))) continue;
      ifPasses = false;
      break;
    }

    let unlessPasses = true;
    for (const condition of _callables(this.unlessCondition)) {
      if (!rtest(await this.evaluateMethodWithEventArgs(object, condition, eventArgs))) continue;
      unlessPasses = false;
      break;
    }

    if (!(ifPasses && unlessPasses)) return false;

    if (Object.keys(this.stateGuards).length === 0) return true;

    return this.validateAndCheckStateGuards(object, this.stateGuards);
  }

  /** @internal */
  private validateAndCheckStateGuards(object: object, guards: Branch["stateGuards"]): boolean {
    return Object.entries(guards).every(([guardType, conditions]) => {
      const check = ([machine, state]: [string, StateName]): boolean =>
        this.checkState(object, machine, state);
      switch (guardType as GuardType) {
        case "ifState":
        case "ifAllStates":
          return Object.entries(conditions).every(check);
        case "unlessState":
        case "unlessAnyState":
          return !Object.entries(conditions).some(check);
        case "ifAnyState":
          return Object.entries(conditions).some(check);
        case "unlessAllStates":
          return !Object.entries(conditions).every(check);
      }
    });
  }

  /** @internal */
  private checkState(object: object, machineName: string, stateName: StateName): boolean {
    const klass = object.constructor as MachineClass;
    const machine = klass.stateMachines.get(machineName);
    if (machine == null) {
      throw new ArgumentError(
        `State machine '${machineName}' is not defined for ${rbModToS(klass)}`,
      );
    }

    const state = machine.states.get(stateName);
    if (state === null) {
      throw new ArgumentError(
        `State '${stateName}' is not defined in state machine '${machineName}'`,
      );
    }

    return state.matches(machine.read(object, "state"));
  }
}
include(Branch, EvalHelpers);

/** @noRailsEquivalent PERMANENT */
function _callables(conditions: GuardConditions["if"]): readonly Callable[] {
  if (conditions == null || (conditions as unknown) === false) return [];
  return Array.isArray(conditions) ? conditions : [conditions as Callable];
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Branch, null, "StateMachines::Branch"]]);
