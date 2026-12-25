import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { isPlainHash, rbObjClassname } from "@blazetrails/ruby-compat/object";
import type { Requirements } from "../branch.js";
import { Callback, type CallbackType, type Terminator } from "../callback.js";
import type { Callable } from "../eval-helpers.js";
import { Event } from "../event.js";
import type { Machine } from "../machine.js";
import type { StateName } from "../namespaces.js";
import { State } from "../state.js";
import { symInspect } from "../sym-inspect.js";

/** @noRailsEquivalent PERMANENT */
export interface CallbackOptions {
  do?: Callable | readonly Callable[] | null;
  if?: Callable | readonly Callable[] | null;
  unless?: Callable | readonly Callable[] | null;
  terminator?: Terminator | null;
  bindToObject?: boolean | null;
  [requirement: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export type CallbackArgument = Callable | CallbackOptions | ReadonlyMap<unknown, unknown>;

export const Parsing = {
  /** @internal */
  parseCallbackArguments(this: Machine, args: CallbackArgument[]): [Requirements, Callable | null] {
    args = [...args];
    const block = typeof args.at(-1) === "function" ? (args.pop() as Callable) : null;
    const methods = args.filter((arg) => !(isPlainHash(arg) || arg instanceof Map)) as Callable[];
    const hashes = args.filter((arg) => isPlainHash(arg) || arg instanceof Map) as object[];

    let parsedOptions: Requirements = {};
    for (const options of hashes) {
      parsedOptions =
        parsedOptions instanceof Map || options instanceof Map
          ? new Map<unknown, unknown>([..._entriesOf(parsedOptions), ..._entriesOf(options)])
          : { ...parsedOptions, ...options };
    }
    if (methods.length > 0) {
      if (parsedOptions instanceof Map) parsedOptions.set("do", methods);
      else (parsedOptions as CallbackOptions).do = methods;
    }
    return [parsedOptions, block];
  },

  /** @internal */
  addCallback(
    this: Machine,
    type: CallbackType,
    options: Requirements,
    block: Callable | null = null,
  ): Callback {
    const callback = new Callback(type, options, ...(block === null ? [] : [block]));
    this.callbacks[type === "around" ? "before" : type].push(callback);
    this.addStates(callback.knownStates);
    return callback;
  },

  /** @internal */
  addStates(this: Machine, newStates: readonly StateName[]): State[] {
    return newStates.map((newState) => {
      if (newState !== null) {
        const conflict = this.states
          .toA()
          .find((state) => state.name !== null && typeof state.name !== typeof newState);
        if (conflict !== undefined) {
          throw new ArgumentError(
            `${symInspect(newState)} state defined as ${rbObjClassname(newState)}, ${symInspect(conflict.name)} defined as ${rbObjClassname(conflict.name)}; all states must be consistent`,
          );
        }
      }

      let state = this.states.get(newState);
      if (state === null) {
        state = new State(this, newState);
        this.states.append(state);

        for (const machine of this.siblingMachines()) machine.states.append(state);
      }

      return state;
    });
  },

  /** @internal */
  addEvents(this: Machine, newEvents: readonly string[]): Event[] {
    return newEvents.map((newEvent) => {
      const conflict = this.events.toA().find((event) => typeof event.name !== typeof newEvent);
      if (conflict !== undefined) {
        throw new ArgumentError(
          `${symInspect(newEvent)} event defined as ${rbObjClassname(newEvent)}, ${symInspect(conflict.name)} defined as ${rbObjClassname(conflict.name)}; all events must be consistent`,
        );
      }

      let event = this.events.get(newEvent);
      if (event === null) {
        event = new Event(this, newEvent);
        this.events.append(event);
      }

      return event;
    });
  },
};

/** @noRailsEquivalent PERMANENT */
function _entriesOf(options: object): Iterable<[unknown, unknown]> {
  return options instanceof Map
    ? (options.entries() as Iterable<[unknown, unknown]>)
    : Object.entries(options);
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Parsing, null, "StateMachines::Machine::Parsing"]]);
