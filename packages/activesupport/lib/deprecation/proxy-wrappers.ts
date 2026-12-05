import { callerLocations, type CallerLocation, type Deprecation } from "../deprecation.js";
import { extend, include, prepend, publicInstanceMethods } from "@blazetrails/ruby-compat/include";
import { constantize } from "../inflector.js";
import { PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbStrSend } from "@blazetrails/ruby-compat/string/method-table";
import { rbMethodName } from "@blazetrails/ruby-compat/symbol";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { ArgumentError } from "../hash-utils.js";

function inspect(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (value === null || value === undefined) return "nil";
  if (Array.isArray(value)) return `[${value.map(inspect).join(", ")}]`;
  return String(value);
}

function undefMethodProxy(
  klass: { prototype: object },
  methodMissing: MethodMissing,
  constMissing?: (this: unknown, name: string) => unknown,
): void {
  Object.setPrototypeOf(
    klass.prototype,
    new Proxy(Object.create(Object.getPrototypeOf(klass.prototype) as object) as object, {
      get(target, prop, receiver: object) {
        if (receiver === klass.prototype || !Object.hasOwn(receiver, "_deprecator")) {
          return Reflect.get(target, prop, receiver);
        }
        if (typeof prop === "symbol" || PROTOCOL_PROBES.has(prop)) return undefined;
        if (prop.startsWith("__")) return Reflect.get(target, prop, receiver);
        if (constMissing !== undefined && /^[A-Z]/.test(prop)) {
          return constMissing.call(receiver, prop);
        }
        return (...args: unknown[]) => methodMissing.call(receiver, prop, args);
      },
    }),
  );
}

type MethodMissing = (this: unknown, called: string, args: unknown[]) => unknown;

export abstract class DeprecationProxy {
  inspect(): string {
    return inspect(this.target);
  }

  protected abstract get target(): unknown;

  protected abstract warn(callstack: CallerLocation[], called: string, args: unknown[]): void;

  private methodMissing(called: string, args: unknown[]): unknown {
    this.warn(callerLocations(), called, args);
    const target = this.target;
    if (called === "equals") return rbEqual(target, args[0]);
    if (typeof target === "string") return rbStrSend(target, called, ...args)[0];
    const value = (target as Record<string, unknown>)[called];
    return typeof value === "function"
      ? (value as (...a: unknown[]) => unknown).apply(target, args)
      : value;
  }
}

export class DeprecatedObjectProxy extends DeprecationProxy {
  private _object: unknown;
  private _message: string;
  private _deprecator: Deprecation;

  constructor(object: unknown, message: string, deprecator: Deprecation) {
    super();
    if (arguments.length !== 3) {
      throw new ArgumentError(`wrong number of arguments (given ${arguments.length}, expected 3)`);
    }
    this._object = object;
    this._message = message;
    this._deprecator = deprecator;
  }

  protected override get target(): unknown {
    return this._object;
  }

  /** @missingRailsName message — PERMANENT */
  protected override warn(callstack: CallerLocation[], _called: string, _args: unknown[]): void {
    this._deprecator.warn(this._message, callstack);
  }
}

export class DeprecatedInstanceVariableProxy extends DeprecationProxy {
  private _instance: Record<string, unknown>;
  private _method: string;
  private _var: string;
  private _deprecator: Deprecation;

  constructor(
    instance: unknown,
    method: string,
    varOrOptions?: string | { deprecator: Deprecation },
    options?: { deprecator: Deprecation },
  ) {
    super();
    const varName = typeof varOrOptions === "string" ? varOrOptions : `@${method}`;
    const kwargs = typeof varOrOptions === "string" ? options : varOrOptions;
    const given = arguments.length - (kwargs === undefined ? 0 : 1);
    if (given < 2 || given > 3) {
      throw new ArgumentError(
        `wrong number of arguments (given ${given}, expected 2..3; required keyword: deprecator)`,
      );
    }
    if (kwargs === undefined || !("deprecator" in kwargs)) {
      throw new ArgumentError("missing keyword: :deprecator");
    }
    const deprecator = kwargs.deprecator;
    this._instance = instance as Record<string, unknown>;
    this._method = method;
    this._var = varName;
    this._deprecator = deprecator;
  }

  protected override get target(): unknown {
    const value = this._instance[this._method];
    return typeof value === "function" ? (value as () => unknown).call(this._instance) : value;
  }

  protected override warn(callstack: CallerLocation[], called: string, args: unknown[]): void {
    this._deprecator.warn(
      `${this._var} is deprecated! Call ${rbMethodName(this._method)}.${rbMethodName(called)} instead of ${this._var}.${rbMethodName(called)}. Args: ${inspect(args)}`,
      callstack,
    );
  }
}

export class DeprecatedConstantProxy {
  private _oldConst: string;
  private _newConst: string;
  private _deprecator: Deprecation;
  private _message: string;

  constructor(
    oldConst: string,
    newConst: string,
    deprecator: Deprecation,
    { message }: { message?: string } = {},
  ) {
    if (arguments.length < 3 || arguments.length > 4) {
      throw new ArgumentError(`wrong number of arguments (given ${arguments.length}, expected 3)`);
    }
    this._oldConst = oldConst;
    this._newConst = newConst;
    this._deprecator = deprecator;
    this._message = message ?? `${oldConst} is deprecated! Use ${newConst} instead.`;
  }

  inspect(): string {
    return inspect(this.target);
  }

  instanceMethods(inherit: boolean = true): string[] {
    return publicInstanceMethods(this.target as object, inherit);
  }

  get name(): string {
    return (this.target as { name: string }).name;
  }

  hash(): unknown {
    const target = this.target as { hash?: () => unknown };
    return typeof target.hash === "function" ? target.hash() : undefined;
  }

  isRespondTo(method: string, includeAll: boolean = false): boolean {
    return rbObjRespondTo(this.target, method);
  }

  class(): unknown {
    return (this.target as object).constructor;
  }

  appendFeatures(base: new (...args: any[]) => any): void {
    this._deprecator.warn(this._message, callerLocations());
    include(base, this.target as object);
  }

  prependFeatures(base: new (...args: any[]) => any): void {
    this._deprecator.warn(this._message, callerLocations());
    prepend(base, this.target as object);
  }

  extended(base: object): void {
    this._deprecator.warn(this._message, callerLocations());
    extend(base, this.target as object);
  }

  private get target(): unknown {
    return constantize(String(this._newConst));
  }

  private constMissing(name: string): unknown {
    this._deprecator.warn(this._message, callerLocations());
    return constGet(this.target as object, name);
  }

  private methodMissing(called: string, args: unknown[]): unknown {
    this._deprecator.warn(this._message, callerLocations());
    const target = this.target;
    if (called === "equals") return rbEqual(target, args[0]);
    if (typeof target === "string") return rbStrSend(target, called, ...args)[0];
    const value = (target as Record<string, unknown>)[called];
    return typeof value === "function"
      ? (value as (...a: unknown[]) => unknown).apply(target, args)
      : value;
  }
}

type MissingHooks = { methodMissing: MethodMissing; constMissing(name: string): unknown };
undefMethodProxy(
  DeprecationProxy,
  (DeprecationProxy.prototype as unknown as MissingHooks).methodMissing,
);
undefMethodProxy(
  DeprecatedConstantProxy,
  (DeprecatedConstantProxy.prototype as unknown as MissingHooks).methodMissing,
  (DeprecatedConstantProxy.prototype as unknown as MissingHooks).constMissing,
);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => DeprecatedConstantProxy, null, "ActiveSupport::Deprecation::DeprecatedConstantProxy"],
  [
    () => DeprecatedInstanceVariableProxy,
    null,
    "ActiveSupport::Deprecation::DeprecatedInstanceVariableProxy",
  ],
  [() => DeprecatedObjectProxy, null, "ActiveSupport::Deprecation::DeprecatedObjectProxy"],
  [() => DeprecationProxy, null, "ActiveSupport::Deprecation::DeprecationProxy"],
]);
