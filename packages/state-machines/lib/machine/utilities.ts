import { Hash } from "@blazetrails/ruby-compat/hash";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { classModule } from "@blazetrails/ruby-compat/class-module";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import {
  rbModName,
  rbModToS,
  rbObjIvarDefined,
  rbObjRespondTo,
  rbSingletonClass,
} from "@blazetrails/ruby-compat/object";
import { rbStrSend } from "@blazetrails/ruby-compat/string/method-table";
import { isMethodDefined, type HelperScope } from "../helper-module.js";
import type { Machine } from "../machine.js";
import type { StateName } from "../namespaces.js";
import { symInspect } from "../sym-inspect.js";
import type { Scope } from "./scoping.js";

const IVAR_PROBE = Object.freeze({});

/** @noRailsEquivalent PERMANENT */
function _methodTable(scope: HelperScope, klass: object): object {
  return typeof klass === "function" && (scope === "instance" || Object.hasOwn(klass, classModule))
    ? (klass as unknown as { prototype: object }).prototype
    : klass;
}

export const Utilities = {
  /** @internal */
  isIvarName(this: Machine, name: string): boolean {
    try {
      rbObjIvarDefined(IVAR_PROBE, `@${name}`);
      return true;
    } catch (error) {
      if (!(error instanceof NameError)) throw error;
      return false;
    }
  },

  /** @internal */
  assertIvarNameBang(this: Machine, name: string, role: string): void {
    if (!this.isIvarName(name)) this.raiseInvalidIvarName(name, role);
  },

  /** @internal */
  raiseInvalidIvarName(this: Machine, name: string, role: string): never {
    throw new ArgumentError(
      `${symInspect(name)} is not a valid ${role}: it must be usable as an instance variable name (@${name})`,
    );
  },

  /** @internal */
  siblingMachines(this: Machine): Machine[] {
    const machines: Machine[] = [];
    for (const [name, machine] of [...this.ownerClass.stateMachines]) {
      if (machine.attribute() === this.attribute() && machine !== this) {
        machines.push(this.ownerClass.stateMachine(name, () => {}));
      }
    }
    return machines;
  },

  /** @internal */
  ownerClassAncestorHasMethod(this: Machine, scope: HelperScope, method: string): object | null {
    if (!this.ownerClassHasMethod(scope, method)) return null;

    const superclasses = rbModAncestors(this.ownerClass).filter(
      (ancestor) => typeof ancestor === "function" && this.ownerClass.prototype instanceof ancestor,
    );

    let current: object = this.ownerClass;
    let superclass = superclasses[0] as object | undefined;
    if (scope === "class") {
      current = rbSingletonClass(current);
      superclass = superclass && rbSingletonClass(superclass);
    }

    const inherited = superclass === undefined ? [] : rbModAncestors(superclass);
    let ancestors = [
      ...rbModAncestors(current).filter((ancestor) => !inherited.includes(ancestor)),
      ...superclasses,
    ];
    const helperModuleIndex = ancestors.indexOf(this._helperModules[scope].table);
    ancestors =
      helperModuleIndex === -1
        ? [...ancestors].reverse()
        : ancestors.slice(helperModuleIndex).reverse();

    return (
      ancestors.find((ancestor) => isMethodDefined(_methodTable(scope, ancestor), method)) ?? null
    );
  },

  /** @internal */
  ownerClassHasMethod(this: Machine, scope: HelperScope, method: string): boolean {
    return isMethodDefined(_methodTable(scope, this.ownerClass), method);
  },

  /** @internal */
  methodConflictMessage(
    this: Machine,
    scope: HelperScope,
    method: string,
    definedIn: object,
  ): string {
    const scopeLabel = scope === "class" ? "Class" : "Instance";
    const name: unknown = rbModName(definedIn);
    const definedInName =
      typeof name === "string" && name !== ""
        ? name
        : typeof definedIn !== "function" && Object.hasOwn(definedIn, "toString")
          ? String(definedIn)
          : rbModToS(definedIn as never);
    const location = this.conflictingMethodLocation(scope, method, definedIn);
    const locationLabel = location !== null ? ` at ${location[0]}:${location[1]}` : "";

    return (
      `${scopeLabel} method "${method}" is already defined in ${definedInName}${locationLabel}, ` +
      "use generic helper instead or set StateMachines::Machine.ignore_method_conflicts = true. " +
      `Defining ${symInspect(this.name)} state machine on ${rbModToS(this.ownerClass)}.`
    );
  },

  /** @internal */
  conflictingMethodLocation(
    this: Machine,
    scope: HelperScope,
    method: string,
    definedIn: object,
  ): [string, number] | null {
    const helperModules = new Hash<string, object>();
    for (const [key, { table }] of Object.entries(this._helperModules)) {
      helperModules.set(key, table);
    }
    if (helperModules.hasValue(definedIn)) return null;

    try {
      return rbObjMethod(_methodTable(scope, definedIn), method).sourceLocation();
    } catch (error) {
      if (!(error instanceof NameError)) throw error;
      return null;
    }
  },

  /** @internal */
  pluralize(this: Machine, word: string): string {
    if (rbObjRespondTo(word, "pluralize")) {
      return rbStrSend(word, "pluralize")[0] as string;
    } else {
      return `${word}s`;
    }
  },

  /** @internal */
  runScope(
    this: Machine,
    scope: Scope,
    machine: Machine,
    klass: object,
    states: readonly (StateName | StateName[])[],
  ): unknown {
    const values = states
      .flat()
      .filter((state) => state != null)
      .map((state) => machine.states.fetch(state).value());
    return scope(klass, values);
  },

  /** @internal */
  addSiblingMachineConfigs(this: Machine): void {
    for (const machine of this.siblingMachines()) {
      machine.states.each((state) => {
        if (this.states.get(state.name) === null) this.states.append(state);
      });
    }
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Utilities, null, "StateMachines::Machine::Utilities"]]);
