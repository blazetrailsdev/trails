import { Map } from "@blazetrails/ruby-compat/concurrent/map";
import { isModuleIncluded, rbModAncestors, rbObjClone } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbObjIsProc } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { constGet } from "@blazetrails/ruby-compat/variable";
import type { AASMClass } from "./namespaces.js";
import { StateMachine } from "./state-machine.js";

function _isClass(klass: unknown): klass is AASMClass {
  return typeof klass === "function" && !rbObjIsProc(klass);
}

export class StateMachineStore {
  private static _stores = new WeakMap<object, StateMachineStore>();

  static get stores(): WeakMap<object, StateMachineStore> {
    return this._stores;
  }

  static register(
    klass: object,
    overwrite: boolean | string | AASMClass = false,
    stateMachine: StateMachine | null = null,
  ): StateMachineStore | StateMachine {
    if (!_isClass(klass)) throw new RuntimeError(`Cannot register ${rbInspect(klass)}`);

    if (overwrite === false) {
      const store = this.stores.get(klass) ?? new this();
      this.stores.set(klass, store);
      return store;
    } else if (overwrite === true) {
      const store = new this();
      this.stores.set(klass, store);
      return store;
    } else if (_isClass(overwrite)) {
      const store = rbObjClone(this.stores.get(overwrite)!);
      this.stores.set(klass, store);
      return store;
    } else if (typeof overwrite === "string") {
      return this.stores.get(klass)!.register(overwrite, stateMachine);
    } else {
      throw new RuntimeError(`Don't know what to do with ${rbInspect(overwrite)}`);
    }
  }

  static fetch(klass: object, fallback: true): StateMachineStore;
  static fetch(klass: object, fallback?: boolean): StateMachineStore | null;
  static fetch(klass: object, fallback = false): StateMachineStore | null {
    const store = this.stores.get(klass) ?? null;
    if (store !== null || !fallback) return store;

    const match = rbModAncestors(klass).find(
      (ancestor) =>
        _isClass(ancestor) &&
        isModuleIncluded(ancestor, constGet(Object, "AASM") as object) &&
        this.stores.get(ancestor) !== undefined,
    );
    if (match === undefined) return null;
    return this.register(klass, match as AASMClass) as StateMachineStore;
  }

  static unregister(klass: object): StateMachineStore | null {
    const store = this.stores.get(klass) ?? null;
    this.stores.delete(klass);
    return store;
  }

  private _machines: Map<string, StateMachine>;

  constructor() {
    this._machines = new Map();
  }

  /** @noRailsEquivalent PERMANENT */
  initializeClone(orig: StateMachineStore): void {
    this._machines = new Map();
    orig._machines.eachPair((name, machine) => {
      this.register(name, rbObjClone(machine));
    });
  }

  machine(name: string): StateMachine | null {
    return this._machines.get(name) ?? null;
  }

  get machineNames(): string[] {
    return this._machines.keys();
  }

  get keys(): string[] {
    return this.machineNames;
  }

  register(name: unknown, machine: unknown, force = false): StateMachine {
    if (typeof name !== "string") {
      throw new RuntimeError(`Cannot use ${rbInspect(name)} for machine name`);
    }
    if (!(machine instanceof StateMachine)) {
      throw new RuntimeError(`Cannot use ${rbInspect(machine)} as a machine`);
    }

    if (force) {
      return this._machines.set(name, machine);
    } else {
      return this._machines.computeIfAbsent(name, () => machine);
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => StateMachineStore, null, "AASM::StateMachineStore"]]);
