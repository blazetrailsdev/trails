import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import {
  camelized,
  isPlainHash,
  rbDefineInspectCustom,
  rbInspect,
  rbObjClassname,
  rbModDefineMethod,
  rbObjId,
  rbObjRespondTo,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { InvalidContext } from "./error.js";
import { isSuperDefined, type HelperMethod } from "./helper-module.js";
import type { Machine } from "./machine.js";
import { StateMachines, type IO, type MachineClass, type StateName } from "./namespaces.js";
import { OptionsValidator } from "./options-validator.js";
import { StateContext } from "./state-context.js";
import type { DrawOptions } from "./stdio-renderer.js";
import { capitalized, symInspect } from "./sym-inspect.js";

/** @noRailsEquivalent PERMANENT */
export type HumanName<T> = string | ((node: T, klass: object) => string);

/** @noRailsEquivalent PERMANENT */
export interface StateOptions {
  initial?: boolean;
  value?: unknown;
  cache?: boolean | null;
  if?: ((value: unknown) => unknown) | null;
  humanName?: HumanName<State> | null;
}

/** @noRailsEquivalent PERMANENT */
export interface StateCallOptions {
  args?: unknown[];
  methodName?: string;
  methodMissing?: (() => unknown) | null;
}

const NOT_PROVIDED = Symbol("__not_provided__");

export class State {
  private _machine: Machine;
  readonly name: StateName;
  readonly qualifiedName: StateName;
  cache: boolean | null;
  initial: boolean;
  matcher: ((value: unknown) => unknown) | null;
  private _humanName: HumanName<State>;
  private _value: unknown;
  private _context: StateContext;

  constructor(
    machine: Machine,
    name: StateName,
    options: StateOptions | null = null,
    {
      initial = false,
      value = NOT_PROVIDED,
      cache = null,
      if: ifCondition = null,
      humanName = null,
      ...extraOptions
    }: StateOptions = {},
  ) {
    if (isPlainHash(options)) {
      OptionsValidator.assertValidKeysBang(options, "initial", "value", "cache", "if", "humanName");
      const given: StateOptions = options;
      ({
        initial = false,
        value = NOT_PROVIDED,
        cache = null,
        if: ifCondition = null,
        humanName = null,
      } = given);
    } else if (options === null) {
      OptionsValidator.assertValidKeysBang(
        extraOptions,
        "initial",
        "value",
        "cache",
        "if",
        "humanName",
      );
    } else {
      throw new ArgumentError(
        `Unexpected positional argument in State initialize: ${symInspect(options)}`,
      );
    }

    this._machine = machine;
    this.name = name;
    this.qualifiedName = name !== null && machine.namespace ? `${machine.namespace}_${name}` : name;
    this._humanName = humanName ?? (name !== null ? name.replaceAll("_", " ") : "nil");
    this._value = value === NOT_PROVIDED ? name : value;
    this.cache = cache;
    this.matcher = ifCondition;
    this.initial = initial === true;
    this._context = new StateContext(this);

    if (name === null) return;

    const conflictingMachines = [...machine.ownerClass.stateMachines].filter(
      ([, otherMachine]) =>
        otherMachine !== machine &&
        otherMachine.states.get(this.qualifiedName, "qualifiedName") !== null,
    );

    const conflict = conflictingMachines.find(
      ([, otherMachine]) => otherMachine.attribute() !== machine.attribute(),
    );
    if (conflict !== undefined) {
      const [, otherMachine] = conflict;
      warn(
        `State ${symInspect(this.qualifiedName)} for ${symInspect(machine.name)} is already defined in ${symInspect(otherMachine.name)}`,
      );
    } else if (conflictingMachines.length === 0) {
      this.addPredicate();
    }
  }

  initializeCopy(_orig: this): void {
    this._context = new StateContext(this);
  }

  get machine(): Machine {
    return this._machine;
  }

  set machine(machine: Machine) {
    this._machine = machine;
    this._context = new StateContext(this);
  }

  isInitial(): boolean {
    return this.initial;
  }

  isFinal(): boolean {
    return !this.machine.events
      .toA()
      .some((event) =>
        event.branches.some((branch) =>
          branch.stateRequirements.some(
            (requirement) =>
              requirement.from.matches(this.name) &&
              !requirement.to.matches(this.name, { from: this.name }),
          ),
        ),
      );
  }

  humanName(klass: object = this._machine.ownerClass): string {
    return typeof this._humanName === "function" ? this._humanName(this, klass) : this._humanName;
  }

  setHumanName(humanName: HumanName<State>): void {
    this._humanName = humanName;
  }

  description(options: { humanName?: boolean } = {}): string {
    const label = options.humanName ? this.humanName() : this.name;
    let description = label ?? "nil";
    if ((this.name ?? "") !== String(this._value ?? "")) {
      description += ` (${typeof this._value === "function" ? "*" : rbInspect(this._value)})`;
    }
    return description;
  }

  value(evaluate = true): unknown {
    if (typeof this._value === "function" && evaluate) {
      if (this.isCacheValue()) {
        this._value = (this._value as () => unknown)();
        this.machine.states.update(this);
        return this._value;
      } else {
        return (this._value as () => unknown)();
      }
    } else {
      return this._value;
    }
  }

  setValue(value: unknown): void {
    this._value = value;
  }

  matches(otherValue: unknown): boolean {
    if (this.matcher === null) return rbEqual(otherValue, this.value());

    const result = this.matcher(otherValue);
    if (result instanceof Promise) {
      throw new ArgumentError(
        `The :if matcher of state ${symInspect(this.name)} in ${symInspect(this.machine.name)} must not answer a promise`,
      );
    }
    return rtest(result);
  }

  /** @missingRailsArgs invalid_context — PERMANENT */
  context(block: (state: StateContext) => unknown): true {
    const context = this._context;
    include(this.machine.ownerClass, context.table);

    const oldMethods = this.contextMethods;
    block(context);
    const newMethods = Object.entries(this.contextMethods).filter(
      ([name, method]) => oldMethods[name] !== method,
    );

    const machineName = this.machine.name;
    const stateName = this.name;

    for (const [methodName, method] of newMethods) {
      const contextName = this.contextNameFor(methodName);

      rbModDefineMethod(context.table, contextName, method);
      const dispatch: HelperMethod = function (this: object, ...args) {
        const state = (this.constructor as MachineClass)
          .stateMachine(machineName)
          .states.fetch(stateName);
        const fallback = (): unknown => {
          if (State.isFallback(this, context, methodName)) {
            return rbCallSuper(this, dispatch, ...args);
          }
          throw state.invalidContext(this, methodName, args);
        };
        return state.call(this, contextName, { args, methodName, methodMissing: fallback });
      };
      rbModDefineMethod(context.table, methodName, dispatch);
    }

    return true;
  }

  get contextMethods(): Record<string, HelperMethod> {
    return Object.fromEntries(
      Object.entries(this._context.table).filter(([, method]) => typeof method === "function"),
    ) as Record<string, HelperMethod>;
  }

  /** @missingRailsArgs invalid_context — PERMANENT */
  call(
    object: object,
    method: string,
    { args = [], methodMissing = null, methodName = method }: StateCallOptions = {},
    block: HelperMethod | null = null,
  ): unknown {
    if (this.machine.states.matchBang(object) === this && rbObjRespondTo(object, method)) {
      return (object as Record<string, HelperMethod>)[method](
        ...args,
        ...(block === null ? [] : [block]),
      );
    } else if (methodMissing !== null) {
      return methodMissing();
    } else {
      throw this.invalidContext(object, methodName, args);
    }
  }

  invalidContext(object: object, methodName: string, args: unknown[] = []): InvalidContext {
    const current = this.machine.states.matchBang(object);
    return new InvalidContext(
      object,
      `State ${symInspect(current.name)} for ${symInspect(this.machine.name)} is not a valid context for calling #${methodName}`,
      methodName,
      args,
    );
  }

  static isFallback(object: object, context: StateContext, methodName: string): boolean {
    const method = (context.table as Record<string, HelperMethod>)[methodName];
    const { respondToMissing } = object as {
      respondToMissing?: (name: string, includePrivate: boolean) => unknown;
    };
    return (
      isSuperDefined(object, method, methodName) ||
      rtest(respondToMissing?.call(object, methodName, true))
    );
  }

  draw(graph: unknown, options: DrawOptions = {}, io: IO | undefined = undefined): unknown {
    return this.machine.renderer.drawState(this, graph, options, io);
  }

  inspect(): string {
    return `#<${rbObjClassname(this)} name=${symInspect(this.name)} value=${rbInspect(this._value ?? null)} initial=${this.isInitial()}>`;
  }

  /** @internal */
  private isCacheValue(): boolean {
    return rtest(this.cache);
  }

  /** @internal */
  private addPredicate(): void {
    const name = camelized(this.qualifiedName!);
    const predicateMethod = `is${capitalized(name)}`;

    const conflictingAncestor = this.machine.ownerClassAncestorHasMethod(
      "instance",
      predicateMethod,
    );
    if (conflictingAncestor) {
      this.warnAboutMethodConflict(predicateMethod, conflictingAncestor);
    } else if (this.machine.ownerClassHasMethod("instance", predicateMethod)) {
      this.warnAboutMethodConflict(predicateMethod, this.machine.ownerClass);
    } else {
      this.machine.defineHelper("instance", predicateMethod, (machine: Machine, object: object) =>
        machine.states.matches(object, this.name),
      );
    }
  }

  /** @internal */
  private contextNameFor(method: string): string {
    return `__${this.machine.name}_${this.name}_${method}_${rbObjId(this._context)}__`;
  }

  /**
   * @internal
   * @missingRailsName send — PERMANENT
   */
  private warnAboutMethodConflict(method: string, definedIn: object): void {
    if (StateMachines.Machine.ignoreMethodConflicts || this.machine.isIgnoreMethodConflict(method))
      return;

    warn(this.machine.methodConflictMessage("instance", method, definedIn));
  }
}
rbDefineInspectCustom(State);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => State, null, "StateMachines::State"]]);
