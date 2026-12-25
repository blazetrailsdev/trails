import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import {
  isPlainHash,
  rbFSend,
  rbModToS,
  rbObjIvarGet,
  rbObjIvarSet,
} from "@blazetrails/ruby-compat/object";
import type { Callable } from "../eval-helpers.js";
import type { Machine } from "../machine.js";
import { Matcher } from "../matcher.js";
import type { StateName } from "../namespaces.js";
import { OptionsValidator } from "../options-validator.js";
import type { State, StateOptions } from "../state.js";
import type { StateContext } from "../state-context.js";
import { symInspect } from "../sym-inspect.js";
import { optionsInspect } from "./event-methods.js";

/** @noRailsEquivalent PERMANENT */
export type StateBlock = (state: StateContext) => unknown;

/** @noRailsEquivalent PERMANENT */
export type StateArgument = StateName | Matcher | Omit<StateOptions, "initial"> | StateBlock;

export const StateMethods = {
  initialState(this: Machine, object: object): State | null {
    if (this._initialState === undefined) return null;

    const name = this.isDynamicInitialState()
      ? this.evaluateMethod(object, this._initialState as Callable)
      : this._initialState;
    if (name instanceof Promise) {
      throw new ArgumentError(
        `The :initial option of state machine ${symInspect(this.name)} on ${rbModToS(this.ownerClass)} must not answer a promise`,
      );
    }
    return this.states.fetch(name);
  },

  isDynamicInitialState(this: Machine): boolean {
    return typeof this._initialState === "function";
  },

  initializeState(
    this: Machine,
    object: object,
    options: { force?: boolean; to?: Record<string, unknown> | null } = {},
  ): void {
    const state = this.initialState(object);
    if (state === null || !(options.force || this.isInitializeState(object))) return;

    const value = state.value();

    const hash = options.to;
    if (hash) {
      hash[this.attribute()] = value;
    } else {
      this.write(object, "state", value);
    }
  },

  state(this: Machine, ...names: StateArgument[]): State | State[] {
    const block = typeof names.at(-1) === "function" ? (names.pop() as StateBlock) : null;
    const options = (isPlainHash(names.at(-1)) ? names.pop() : {}) as Omit<StateOptions, "initial">;
    OptionsValidator.assertValidKeysBang(options, "value", "cache", "if", "humanName");

    if (block !== null) this._states.context(names, block);

    let states: State[];
    if (names[0] instanceof Matcher) {
      if (Object.keys(options).length > 0) {
        throw new ArgumentError(
          `Cannot configure states when using matchers (using ${optionsInspect(options)})`,
        );
      }

      states = this.addStates(names[0].values as StateName[]);
    } else {
      states = this.addStates(names as StateName[]);

      for (const state of states) {
        if ("value" in options) {
          state.setValue(options.value);
          this.states.update(state);
        }

        if ("humanName" in options) state.setHumanName(options.humanName!);
        if ("cache" in options) state.cache = options.cache ?? null;
        if ("if" in options) state.matcher = options.if ?? null;
      }
    }

    return states.length === 1 ? states[0] : states;
  },

  otherStates(this: Machine, ...names: StateArgument[]): State | State[] {
    return StateMethods.state.call(this, ...names);
  },

  read(this: Machine, object: object, attribute: string, ivar = false): unknown {
    attribute = this.attribute(attribute === "eventTransition" ? "event_transition" : attribute);
    return (ivar ? rbObjIvarGet(object, `@_${attribute}`) : rbFSend(object, attribute)) ?? null;
  },

  write(this: Machine, object: object, attribute: string, value: unknown, ivar = false): unknown {
    attribute = this.attribute(attribute === "eventTransition" ? "event_transition" : attribute);
    if (ivar) rbObjIvarSet(object, `@_${attribute}`, value);
    else if (Object.hasOwn(object, attribute)) {
      (object as Record<string, unknown>)[attribute] = value;
    } else rbFSend(object, `${attribute}=`, value);
    return value;
  },

  /** @internal */
  isInitializeState(this: Machine, object: object): boolean {
    const value = this.read(object, "state");
    return (
      (value === null ||
        value === "" ||
        (Array.isArray(value) && value.length === 0) ||
        (isPlainHash(value) && Object.keys(value).length === 0)) &&
      this.states.get(value, "value") === null
    );
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => StateMethods, null, "StateMachines::Machine::StateMethods"]]);
