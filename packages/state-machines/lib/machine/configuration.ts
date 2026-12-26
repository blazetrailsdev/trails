import { extend, include, isModuleIncluded, rbObjDup } from "@blazetrails/ruby-compat/include";
import { camelized } from "@blazetrails/ruby-compat/object";
import type { Callable } from "../eval-helpers.js";
import { ClassMethods, InstanceMethods } from "../extensions.js";
import { HelperModule } from "../helper-module.js";
import type { Machine } from "../machine.js";
import type { MachineClass, StateName } from "../namespaces.js";
import type { Messages } from "./class-methods.js";

/** @noRailsEquivalent PERMANENT */
export interface MachineOptions {
  attribute?: string | null;
  initial?: StateName | Exclude<Callable, string>;
  initialize?: boolean | null;
  action?: string | null;
  plural?: string | null;
  namespace?: string | null;
  integration?: string | false | null;
  messages?: Messages | null;
  useTransactions?: boolean | null;
  [integrationOption: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export type MachineBlock = (machine: Machine) => unknown;

export const Configuration = {
  initializeCopy(this: Machine, _orig: Machine): void {
    this._events = rbObjDup(this._events);
    this._events.machine = this;
    this._states = rbObjDup(this._states);
    this._states.machine = this;
    this._callbacks = {
      before: [...this._callbacks.before],
      after: [...this._callbacks.after],
      failure: [...this._callbacks.failure],
    };
  },

  get ownerClass(): MachineClass {
    return (this as unknown as Machine)._ownerClass;
  },

  set ownerClass(klass: MachineClass) {
    const machine = this as unknown as Machine;
    machine._ownerClass = klass;

    const helperModules = (machine._helperModules = {
      instance: new HelperModule(this as unknown as Machine, "instance"),
      class: new HelperModule(this as unknown as Machine, "class"),
    });
    extend(klass, helperModules.class.table);
    include(klass, helperModules.instance.table);

    if (!isModuleIncluded(klass, InstanceMethods)) {
      extend(klass, ClassMethods);
      include(klass, InstanceMethods);

      if (machine._isInitializeState) machine.defineStateInitializer();
    }

    klass.stateMachines.set(machine.name, machine);
  },

  setInitialState(this: Machine, newInitialState: MachineOptions["initial"]): void {
    this._initialState = newInitialState ?? null;
    if (!this.isDynamicInitialState()) this.addStates([this._initialState as StateName]);

    this.states.each((state) => {
      state.initial = state.name === this._initialState;
    });

    this.scheduleConflictingAttributeDefaultCheck();
  },

  attribute(this: Machine, name = "state"): string {
    return name === "state" ? this._attribute : camelized(`${this.name}_${name}`);
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Configuration, null, "StateMachines::Machine::Configuration"]]);
