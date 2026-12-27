import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { Method } from "@blazetrails/ruby-compat/method";
import {
  rbObjClass,
  camelized,
  isPlainHash,
  rbDefineInspectCustom,
  rbInspect,
  rbObjClassname,
  rbObjIvarDefined,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjRemoveInstanceVariable,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { Branch, GUARD_KEYS, splitConditions } from "./branch.js";
import type { CallbackType } from "./callback.js";
import { InvalidTransition } from "./error.js";
import type { Callable } from "./eval-helpers.js";
import type { EventRequirements } from "./event-collection.js";
import type { Machine } from "./machine.js";
import { LoopbackMatcher, Matcher } from "./matcher.js";
import { MatcherHelpers } from "./matcher-helpers.js";
import type {
  IO,
  RefusalReason,
  StateName,
  TransitionConditions,
  TransitionRequirements,
} from "./namespaces.js";
import { OptionsValidator } from "./options-validator.js";
import type { EventOptions } from "./machine/event-methods.js";
import type { HumanName } from "./state.js";
import type { DrawOptions } from "./stdio-renderer.js";
import { capitalized, symInspect } from "./sym-inspect.js";
import { Transition } from "./transition.js";

const BRANCH_CALLBACK_TYPES = ["before", "around", "after"] as const;

type Refusals = Hash<[string, string], RefusalReason>;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Event extends Readonly<typeof MatcherHelpers> {}

export class Event {
  static readonly REFUSALS_VARIABLE = "@_state_machine_refusals";

  machine: Machine;
  readonly name: string;
  readonly qualifiedName: string;
  private _humanName: HumanName<Event>;
  declare branches: Branch[];
  declare knownStates: StateName[];

  static clearRefusals(object: object): void {
    if (Object.isFrozen(object) || !rbObjIvarDefined(object, this.REFUSALS_VARIABLE)) return;

    rbObjRemoveInstanceVariable(object, this.REFUSALS_VARIABLE);
  }

  constructor(
    machine: Machine,
    name: string,
    options: EventOptions | null = null,
    { humanName = null, ...extraOptions }: EventOptions = {},
  ) {
    if (isPlainHash(options)) {
      OptionsValidator.assertValidKeysBang(options, "humanName");
      humanName = (options as EventOptions).humanName ?? null;
    } else if (options === null) {
      OptionsValidator.assertValidKeysBang(extraOptions, "humanName");
    } else {
      throw new ArgumentError(
        `Unexpected positional argument in Event initialize: ${symInspect(options)}`,
      );
    }

    this.machine = machine;
    this.name = name;
    this.qualifiedName = machine.namespace ? `${name}_${machine.namespace}` : name;
    this._humanName = humanName ?? name.replaceAll("_", " ");
    this.reset();

    const conflict = [...machine.ownerClass.stateMachines].find(
      ([, otherMachine]) =>
        otherMachine !== machine &&
        otherMachine.events.get(this.qualifiedName, "qualifiedName") !== null,
    );
    if (conflict !== undefined) {
      const [, otherMachine] = conflict;
      warn(
        `Event ${symInspect(this.qualifiedName)} for ${symInspect(machine.name)} is already defined in ${symInspect(otherMachine.name)}`,
      );
    } else {
      this.addActions();
    }
  }

  initializeCopy(_orig: this): void {
    this.branches = [...this.branches];
    this.knownStates = [...this.knownStates];
  }

  humanName(klass: object = this.machine.ownerClass): string {
    return typeof this._humanName === "function" ? this._humanName(this, klass) : this._humanName;
  }

  setHumanName(humanName: HumanName<Event>): void {
    this._humanName = humanName;
  }

  context(block: (event: Event) => unknown): unknown {
    return block(this);
  }

  transition(
    options: TransitionRequirements,
    conditions: TransitionConditions | null = null,
  ): Branch {
    const [requirements, keywords] = splitConditions<TransitionConditions>(options, conditions, [
      ...GUARD_KEYS,
      ...BRANCH_CALLBACK_TYPES,
      "do",
    ]);
    if (requirements.size === 0 && Object.keys(keywords).length === 0) {
      throw new ArgumentError("Must specify as least one transition requirement");
    }
    if ("do" in keywords) {
      throw new ArgumentError("transition does not take do:; use after: (or before:/around:)");
    }

    const { before: _before, around: _around, after: _after, ...guards } = keywords;
    const given = Object.entries(keywords).filter(([key]) =>
      (BRANCH_CALLBACK_TYPES as readonly string[]).includes(key),
    ) as [CallbackType, unknown][];
    if (given.length > 0 && requirements.size === 0) {
      throw this.reservedKeyError(...given[0]);
    }

    const callbacks = given.map(([type, callables]) => {
      this.assertBranchCallbackBang(type, callables);
      return this.machine.branchCallback(type, callables as Callable | Callable[]);
    });

    const stateKeys = ["from", "to", "exceptFrom", "exceptTo"];
    const keys = [...requirements.keys()] as string[];
    if (
      keys.some((key) => stateKeys.includes(key)) &&
      keys.every((key) => [...stateKeys, "on", "exceptOn"].includes(key))
    ) {
      OptionsValidator.assertValidKeysBang(Object.fromEntries(requirements), ...stateKeys);
    }
    OptionsValidator.assertValidKeysBang(guards, ...GUARD_KEYS);

    const branch = new Branch(
      requirements,
      Branch.optionsWithCallbacks({ ...guards, on: this.name }, callbacks),
    );
    this.branches.push(branch);
    this.knownStates = [...new Set([...this.knownStates, ...branch.knownStates])];
    return branch;
  }

  async canFire(object: object, requirements: EventRequirements = {}): Promise<boolean> {
    return (await this.transitionFor(object, requirements)) !== null;
  }

  /** @missingRailsCall order:constructor,filter — PERMANENT */
  async transitionFor(
    object: object,
    requirements: EventRequirements = {},
    ...eventArgs: unknown[]
  ): Promise<Transition | null> {
    OptionsValidator.assertValidKeysBang(requirements, "from", "to", "guard");
    const customFromState = Object.hasOwn(requirements, "from");
    if (!customFromState) requirements.from = this.machine.states.matchBang(object).name;

    for (const branch of this.branches) {
      const match = await branch.match(object, requirements, eventArgs);
      if (match === null) continue;

      const from = requirements.from!;
      let to: StateName;
      if (match.to instanceof LoopbackMatcher) {
        to = from;
      } else {
        const values = Object.hasOwn(requirements, "to")
          ? [requirements.to!].flat()
          : [...new Set([from, ...this.machine.states.map((state) => state.name)])];

        to = match.to.filter(values)[0] ?? null;
      }

      return new Transition(object, this.machine, this.name, from, to, !customFromState, {
        branch,
      });
    }

    return null;
  }

  async fire(object: object, ...eventArgs: unknown[]): Promise<Transition | false> {
    this.machine.reset(object);

    let transition;
    try {
      transition = await this.transitionFor(object, {}, ...eventArgs);
    } catch (error) {
      if (!throwDataP(error)) this.recordRefusal(object, null);
      throw error;
    }

    if (transition !== null) {
      return transition.perform(...eventArgs);
    } else {
      this.recordRefusal(object, await this.refusalWithoutTransition(object));
      await this.onFailure(object, ...eventArgs);
      return false;
    }
  }

  refusal(object: object): RefusalReason | null {
    if (Object.isFrozen(object)) return null;

    const refusals = rbObjIvarGet(object, Event.REFUSALS_VARIABLE) as Refusals | null;
    return refusals?.get([this.machine.name, this.name]) ?? null;
  }

  recordRefusal(object: object, reason: RefusalReason | null): void {
    if (Object.isFrozen(object)) return;

    const key: [string, string] = [this.machine.name, this.name];
    let refusals = rbObjIvarGet(object, Event.REFUSALS_VARIABLE) as Refusals | null;
    if (reason !== null) {
      refusals ??= rbObjIvarSet(object, Event.REFUSALS_VARIABLE, new Hash()) as Refusals;
      refusals.set(key, reason);
    } else {
      refusals?.delete(key);
    }
  }

  async refusalWithoutTransition(object: object): Promise<RefusalReason> {
    const query = { from: this.machine.states.matchBang(object).name, guard: false };
    for (const branch of this.branches) {
      if (await branch.matches(object, query)) return "guard";
    }
    return "noTransition";
  }

  /** @missingRailsName class — PERMANENT */
  async onFailure(object: object, ...args: unknown[]): Promise<void> {
    const state = this.machine.states.matchBang(object);
    this.machine.invalidate(object, "state", "invalidTransition", [
      ["event", this.humanName(rbObjClass(object))],
      ["state", state.humanName(rbObjClass(object))],
    ]);

    const transition = new Transition(object, this.machine, this.name, state.name, state.name);
    if (args.some((arg) => rtest(arg))) transition.args = args;
    await transition.runCallbacks({ before: false });
  }

  reset(): void {
    this.branches = [];
    this.knownStates = [];
  }

  draw(graph: unknown, options: DrawOptions = {}, io: IO | undefined = undefined): unknown {
    return this.machine.renderer.drawEvent(this, graph, options, io);
  }

  inspect(): string {
    const transitions = this.branches
      .flatMap((branch) =>
        branch.stateRequirements.map(
          (stateRequirement) =>
            `${stateRequirement.from.description()} => ${stateRequirement.to.description()}`,
        ),
      )
      .join(", ");

    return `#<${rbObjClassname(this)} name=${symInspect(this.name)} transitions=[${transitions}]>`;
  }

  /** @internal */
  protected addActions(): void {
    const { name } = this;
    const method = camelized(this.qualifiedName);
    const canMethod = `can${capitalized(method)}`;

    this.machine.defineHelper(
      "instance",
      canMethod,
      (machine: Machine, object: object, requirements?: EventRequirements) =>
        machine.event(name).canFire(object, requirements),
    );

    this.machine.defineHelper(
      "instance",
      `${method}Transition`,
      (machine: Machine, object: object, requirements?: EventRequirements, ...args: unknown[]) =>
        machine.event(name).transitionFor(object, requirements, ...args),
    );

    this.machine.defineHelper(
      "instance",
      method,
      (machine: Machine, object: object, ...args: unknown[]) =>
        machine.event(name).fire(object, ...args),
    );

    this.machine.defineHelper("instance", `${method}Refusal`, {
      get: (machine: Machine, object: object) => machine.event(name).refusal(object),
    });

    this.machine.defineHelper(
      "instance",
      `${method}Bang`,
      async (machine: Machine, object: object, ...args: unknown[]) => {
        const fire = (object as Record<string, (...args: unknown[]) => unknown>)[method];
        const result = await fire.apply(object, args);
        if (!rtest(result)) throw new InvalidTransition(object, machine, name);
        return result;
      },
    );
  }

  /** @internal */
  private assertBranchCallbackBang(type: CallbackType, callables: unknown): void {
    const values = Array.isArray(callables) ? (callables as unknown[]) : [callables];
    if (values.length === 0) {
      throw new ArgumentError(`${type}: needs at least one method name, Proc or Method`);
    }

    const invalid = values.filter(
      (value) =>
        !(typeof value === "string" || typeof value === "function" || value instanceof Method),
    );
    if (invalid.length === 0) return;

    throw new ArgumentError(
      `${type}: takes method names (Symbol/String), Procs or Methods, not ${rbInspect(invalid[0] ?? null)}`,
    );
  }

  /** @internal */
  private reservedKeyError(type: CallbackType, value: unknown): ArgumentError {
    const to = value instanceof Matcher ? value.description() : symInspect(value);
    return new ArgumentError(
      `${type}: is reserved in transition for a branch callback; ` +
        `to transition from a state named ${symInspect(type)}, write \`transition from: ${symInspect(type)}, to: ${to}\``,
    );
  }
}
include(Event, MatcherHelpers);
rbDefineInspectCustom(Event);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Event, null, "StateMachines::Event"]]);
