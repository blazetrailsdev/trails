import { _superDefinedLater, extend, reopenable } from "@blazetrails/ruby-compat/include";
import { displacedSlotFor } from "@blazetrails/ruby-compat/method-cache";
import {
  isAbsentHalf,
  rbModDefineMethod,
  rbModName,
  rbModToS,
  superSlotFor,
} from "@blazetrails/ruby-compat/object";
import type { Machine } from "./machine.js";
import type { MachineClass } from "./namespaces.js";
import { symInspect } from "./sym-inspect.js";

/** @noRailsEquivalent PERMANENT */
export type HelperScope = "instance" | "class";

/** @noRailsEquivalent PERMANENT */
export type HelperMethod = (this: any, ...args: any[]) => unknown; // eslint-disable-line @typescript-eslint/no-explicit-any

/** @noRailsEquivalent PERMANENT */
export interface HelperAccessor {
  get?: (machine: Machine, object: object) => unknown;
  set?: (machine: Machine, object: object, value: unknown) => void;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function moduleTable(toS: () => string): object {
  return Object.defineProperties(
    {},
    {
      [reopenable]: { value: true },
      toString: { value: toS },
    },
  );
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function isSuperDefined(receiver: object, method: HelperMethod, name: string): boolean {
  const displaced = displacedSlotFor(method);
  return (
    superSlotFor(method, name).slot in receiver ||
    (displaced !== undefined && displaced in receiver) ||
    _superDefinedLater(receiver, method) !== undefined
  );
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function isMethodDefined(target: object, method: string): boolean {
  const writer = method.endsWith("=");
  const name = writer ? method.slice(0, -1) : method;
  for (let table: object | null = target; table; table = Object.getPrototypeOf(table) as object) {
    const own = Object.getOwnPropertyDescriptor(table, name);
    if (own === undefined) continue;
    if ("value" in own) return !writer || typeof own.value !== "function";
    const half = writer ? own.set : own.get;
    if (half !== undefined && !isAbsentHalf(half)) return true;
  }
  return false;
}

export class HelperModule {
  private _machine: Machine;
  private _kind: HelperScope;
  readonly #table: object;

  constructor(machine: Machine, kind: HelperScope) {
    this._machine = machine;
    this._kind = kind;
    this.#table = moduleTable(() => this.toString());
  }

  /** @noRailsEquivalent PERMANENT */
  get table(): object {
    return this.#table;
  }

  /** @noRailsEquivalent PERMANENT */
  defineMethod(method: string, body: HelperMethod | PropertyDescriptor): void {
    if (this._kind === "instance") {
      const own = Object.getOwnPropertyDescriptor(this.table, method);
      rbModDefineMethod(
        this.table,
        method,
        typeof body === "function" ? body : { get: own?.get, set: own?.set, ...body },
      );
      return;
    }

    if (typeof body !== "function") return;

    const klass = this._machine.ownerClass;
    Object.defineProperty(this.table, method, {
      value: body,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    extend(klass, this.table);
  }

  toString(): string {
    const ownerClass: MachineClass = this._machine.ownerClass;
    const ownerClassName = rbModName(ownerClass) || rbModToS(ownerClass);
    return `${ownerClassName} ${symInspect(this._machine.name)} ${this._kind} helpers`;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => HelperModule, null, "StateMachines::HelperModule"]]);
