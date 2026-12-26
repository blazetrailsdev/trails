import { block as rbBlock, except, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { isPlainHash, rbFSend, rbModDefineMethod, rtest } from "@blazetrails/ruby-compat/object";
import type { Branch } from "./branch.js";
import { EvalHelpers, type Callable } from "./eval-helpers.js";
import { moduleTable, type HelperMethod } from "./helper-module.js";
import type { Machine } from "./machine.js";
import type { ExplicitRequirements, MachineClass, TransitionConditions } from "./namespaces.js";
import { OptionsValidator } from "./options-validator.js";
import type { State } from "./state.js";

/** @noRailsEquivalent PERMANENT */
function _isThenable(value: unknown): value is PromiseLike<unknown> {
  return value != null && typeof (value as PromiseLike<unknown>).then === "function";
}

export interface StateContext extends Included<typeof EvalHelpers> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [forwarded: string]: any;
}

export class StateContext {
  readonly state: State;
  readonly machine: Machine;
  /** @noRailsEquivalent PERMANENT */
  declare readonly table: object;
  private _condition: (object: object) => boolean;

  constructor(state: State) {
    this.state = state;
    this.machine = state.machine;
    Object.defineProperty(this, "table", {
      value: moduleTable(() => `${this.machine.name} ${state.name} context`),
    });

    const stateName = state.name;
    const machineName = this.machine.name;
    this._condition = (object) =>
      (object.constructor as MachineClass)
        .stateMachine(machineName)
        .states.matches(object, stateName);

    return new Proxy(this, {
      get(target, prop, receiver) {
        if (Reflect.has(target, prop) || typeof prop === "symbol" || prop === "then") {
          return Reflect.get(target, prop, receiver) as unknown;
        }
        return (...args: unknown[]) => target.methodMissing(prop, ...args);
      },
    });
  }

  /** @noRailsEquivalent PERMANENT */
  defineMethod(name: string, body: HelperMethod): string {
    rbModDefineMethod(this.table, name, body);
    return name;
  }

  transition(options: object, conditions: TransitionConditions = {}): Branch | Branch[] {
    const given = { ...options, ...conditions } as Record<string, unknown>;
    OptionsValidator.assertValidKeysBang(
      except(given, "do"),
      "from",
      "to",
      "on",
      "if",
      "unless",
      "before",
      "around",
      "after",
    );
    const {
      from = null,
      to = null,
      ...rest
    } = given as ExplicitRequirements & TransitionConditions;
    if (rest.on == null) throw new ArgumentError("Must specify :on event");
    if ((to === null) === (from === null)) {
      throw new ArgumentError("Must specify either :to or :from state");
    }

    return this.machine.transition(
      to !== null ? { from: this.state.name, to } : { from, to: this.state.name },
      rest,
    );
  }

  methodMissing(method: string, ...args: unknown[] | [...unknown[], HelperMethod]): unknown {
    const last = args.at(-1);
    const block =
      typeof last === "function"
        ? [rbBlockGivenP(last) ? last : rbBlock(last as HelperMethod)]
        : [];
    if (block.length > 0) args.pop();
    if (!isPlainHash(args.at(-1))) args.push({});
    const options = args.at(-1) as Record<string, unknown>;
    const { if: ifCondition, unless: unlessCondition } = options;
    delete options.if;
    delete options.unless;

    const proxyCondition = this._condition;
    const conditions: [Callable, boolean][] = [
      ...[ifCondition ?? []].flat().map((c): [Callable, boolean] => [c as Callable, true]),
      ...[unlessCondition ?? []].flat().map((c): [Callable, boolean] => [c as Callable, false]),
    ];
    const passes = (object: object, position: number): boolean | PromiseLike<boolean> => {
      for (let i = position; i < conditions.length; i++) {
        const [condition, expected] = conditions[i];
        const result = EvalHelpers.evaluateMethod(object, condition);
        if (_isThenable(result)) {
          return result.then((value) => rtest(value) === expected && passes(object, i + 1));
        }
        if (rtest(result) !== expected) return false;
      }
      return true;
    };
    options.if = function (this: object, ...conditionArgs: unknown[]) {
      const object = conditionArgs[0] ?? this;
      const result = EvalHelpers.evaluateMethod(object, proxyCondition);
      if (_isThenable(result)) return result.then((value) => rtest(value) && passes(object, 0));
      return rtest(result) && passes(object, 0);
    };

    return rbFSend(this.machine.ownerClass, method, ...args, ...block);
  }
}
include(StateContext, EvalHelpers);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => StateContext, null, "StateMachines::StateContext"]]);
