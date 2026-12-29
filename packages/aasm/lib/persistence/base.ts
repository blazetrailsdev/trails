import { extend, included } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { camelized, rbFSend, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { Base as AASMBase } from "../base.js";
import type { AASMClass, AASMRecord } from "../namespaces.js";

type ScopeClass = AASMClass & {
  aasmCreateScope(stateMachineName: string, scopeName: string): void;
};
interface PersistedRecord extends AASMRecord {
  isAasmNewRecord(): boolean;
  isNewRecord(): boolean;
}

export const ClassMethods = {
  aasmColumn(this: AASMClass, attributeName: string | null = null): string {
    warn("[DEPRECATION] aasm_column is deprecated. Use aasm.attribute_name instead");
    return this.aasm().attributeName(attributeName);
  },
};

export const Base = {
  [included](base: object): void {
    extend(base, ClassMethods);
  },

  aasmReadState(this: PersistedRecord, name = "default"): string | null {
    const klass = this.constructor as unknown as AASMClass;
    const state = rbFSend(this, klass.aasm(name).attributeName());
    if (!rtest(state) || state === "") {
      return this.isAasmNewRecord()
        ? this.aasm(name).determineStateName(klass.aasm(name).initialState())
        : null;
    } else {
      return String(state);
    }
  },

  isAasmNewRecord(this: PersistedRecord): boolean {
    return this.isNewRecord();
  },
};
Object.defineProperty(Base, "ClassMethods", { value: ClassMethods });

declare module "../base.js" {
  interface Base {
    stateWithScope(...args: unknown[]): string[];
    stateWithoutScope(...args: unknown[]): string[];
    /** @internal */
    isCreateScope(name: string): boolean;
    /** @internal */
    createScope(name: string): void;
    /** @internal */
    createScopes(name: string): void;
  }
}

export function stateWithScope(this: AASMBase, ...args: unknown[]): string[] {
  const names = this.stateWithoutScope(...args);
  for (const name of names) {
    this.createScopes(name);
  }
  return names;
}
export const stateWithoutScope = AASMBase.prototype.state as (...args: unknown[]) => string[];
export const state = stateWithScope;

/**
 * @internal
 * @inventedArm && — PERMANENT
 */
export function isCreateScope(this: AASMBase, name: string): boolean {
  return (
    rtest(this.stateMachine.config.createScopes) &&
    name !== "new" &&
    !rbObjRespondTo(this.klass, camelized(name)) &&
    rbObjRespondTo(this.klass, "aasmCreateScope")
  );
}

/** @internal */
export function createScope(this: AASMBase, name: string): void {
  if (this.isCreateScope(name)) {
    (this.klass as ScopeClass).aasmCreateScope(this["_name"], name);
  }
}

/** @internal */
export function createScopes(this: AASMBase, name: string): void {
  if (this.isNamespace()) {
    const namepacedName = `${this.namespace()}_${name}`;
    this.createScope(namepacedName);
  }
  this.createScope(name);
}

Object.assign(AASMBase.prototype, {
  stateWithScope,
  stateWithoutScope,
  state,
  isCreateScope,
  createScope,
  createScopes,
});

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Base, null, "AASM::Persistence::Base"],
  [() => ClassMethods, null, "AASM::Persistence::Base::ClassMethods"],
]);
