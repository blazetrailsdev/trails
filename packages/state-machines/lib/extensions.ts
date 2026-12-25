import {
  extended,
  isModuleIncluded,
  rbCallSuper,
  rbObjDup,
} from "@blazetrails/ruby-compat/include";
import {
  rbObjIvarDefined,
  rbObjRemoveInstanceVariable,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { InvalidParallelTransition } from "./error.js";
import { Event } from "./event.js";
import { MachineCollection, type InitializeStatesOptions } from "./machine-collection.js";
import type { MachineClass } from "./namespaces.js";

export const ClassMethods = {
  [extended](base: MachineClass & { _stateMachines?: MachineCollection }): void {
    Object.defineProperty(base, "_stateMachines", {
      value: new MachineCollection(),
      writable: true,
      configurable: true,
    });
  },

  get stateMachines(): MachineCollection {
    const klass = this as unknown as { _stateMachines: MachineCollection };
    if (!Object.hasOwn(klass, "_stateMachines")) {
      const superclass = Object.getPrototypeOf(klass) as MachineClass;
      Object.defineProperty(klass, "_stateMachines", {
        value: rbObjDup(superclass.stateMachines),
        writable: true,
        configurable: true,
      });
    }
    return klass._stateMachines;
  },
};

export const InstanceMethods = {
  TRANSIENT_VARIABLES: ["@_state_machine_transition_claims"] as readonly string[],

  async fireEvents(this: object, ...events: (string | boolean)[]): Promise<unknown> {
    return (this.constructor as MachineClass).stateMachines.fireEvents(this, ...events);
  },

  async fireEventsBang(this: object, ...events: (string | boolean)[]): Promise<unknown> {
    const runAction = typeof events.at(-1) === "boolean" ? (events.pop() as boolean) : true;
    const { fireEvents } = this as typeof InstanceMethods;
    const result = await fireEvents.call(this, ...events, runAction);
    if (!rtest(result)) throw new InvalidParallelTransition(this, events as string[]);
    return result;
  },

  initializeCopy(this: object, orig: object): void {
    rbCallSuper(this, InstanceMethods.initializeCopy, orig);
    Event.clearRefusals(this);
    for (const ivar of InstanceMethods.TRANSIENT_VARIABLES) {
      if (rbObjIvarDefined(this, ivar)) rbObjRemoveInstanceVariable(this, ivar);
    }
  },

  /** @internal */
  initializeStateMachines<T = null>(
    this: object,
    options: InitializeStatesOptions | (() => T) = {},
    block: (() => T) | null = null,
  ): T | null {
    if (typeof options === "function") {
      block = options;
      options = {};
    }
    const klass = this.constructor as MachineClass;
    if (!isModuleIncluded(klass, InstanceMethods)) return block === null ? null : block();
    return klass.stateMachines.initializeStates(this, options, {}, block);
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => ClassMethods, null, "StateMachines::ClassMethods"],
  [() => InstanceMethods, null, "StateMachines::InstanceMethods"],
]);
