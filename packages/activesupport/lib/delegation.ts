import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { iseqLocationSetup } from "@blazetrails/ruby-compat/method";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { NilClass } from "@blazetrails/ruby-compat/nil-class";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import {
  rbModName,
  rbModToS,
  rbObjClass,
  rbFSend,
  rbObjRespondTo,
  nameErrMesgReceiver,
} from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { constantize, safeConstantize } from "./inflector.js";
import { callerLocations, type CallerLocation } from "./deprecation/reporting.js";
import { KERNEL_METHODS, PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";

export class DelegationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DelegationError";
  }

  static nilTarget(methodName: string, target: string): DelegationError {
    return new DelegationError(`${methodName} delegated to ${target}, but ${target} is nil`);
  }
}

export interface DelegateOptions {
  location?: CallerLocation | null;
  to?: string | object | null;
  prefix?: boolean | string | null;
  allowNil?: boolean | null;
  nilable?: boolean | null;
  private?: boolean | null;
  as?: (abstract new (...args: never[]) => object) | null;
  signature?: string | null;
}

/** @noRailsEquivalent PERMANENT */
const undecided = new WeakSet<object>();

/** @perf 2x — PERMANENT */
const inherited = new WeakMap<object, Set<string>>();

/** @perf 2x — PERMANENT */
const lookupGetter = (
  Object.prototype as {
    __lookupGetter__?(this: unknown, name: string): (() => unknown) | undefined;
  }
).__lookupGetter__!;

/** @perf 2x — PERMANENT */
function _isInherited(value: unknown, name: string): boolean {
  const klass = Object.getPrototypeOf(value) as object | null;
  return klass !== null && inherited.get(klass)?.has(name) === true;
}

/** @perf 2x — PERMANENT */
function _rememberInherited(value: unknown, name: string): void {
  const klass = Object.getPrototypeOf(value) as object | null;
  if (klass === null || Object.hasOwn(value as object, name)) return;
  if (!inherited.has(klass)) inherited.set(klass, new Set());
  inherited.get(klass)!.add(name);
}

/** @perf 5x — PERMANENT */
function sendOrRead(value: unknown, name: string, args: unknown[]): unknown {
  const read = (value as Record<string, unknown>)[name];
  if (typeof read !== "function") return read;
  if (_isInherited(value, name)) {
    const getter = lookupGetter.call(value, name);
    return getter === undefined || undecided.has(getter) ? read.apply(value, args) : read;
  }
  let descriptor: PropertyDescriptor | undefined;
  for (let o: object | null = Object(value); o && !descriptor; o = Object.getPrototypeOf(o)) {
    descriptor = Object.getOwnPropertyDescriptor(o, name);
  }
  if (descriptor) _rememberInherited(value, name);
  return descriptor && ("value" in descriptor || undecided.has(descriptor.get!))
    ? read.apply(value, args)
    : read;
}

function receiverValue(owner: object, self: unknown, segments: string[], start = 0): unknown {
  let value = self;
  for (let i = start; i < segments.length; i++) {
    const segment = segments[i];
    if (value == null) return value;
    if (value instanceof Promise) {
      return value.then((loaded) => receiverValue(owner, loaded, segments, i));
    }
    value =
      i === 0 && /^[A-Z]/.test(segment) ? constGet(owner, segment) : sendOrRead(value, segment, []);
  }
  return value;
}

export namespace Delegation {
  // prettier-ignore
  export const RUBY_RESERVED_KEYWORDS = ["__ENCODING__", "__LINE__", "__FILE__", "alias", "and", "BEGIN", "begin", "break",
    "case", "class", "def", "defined?", "do", "else", "elsif", "END", "end", "ensure", "false", "for", "if", "in", "module", "next", "nil",
    "not", "or", "redo", "rescue", "retry", "return", "self", "super", "then", "true", "undef", "unless", "until", "when", "while", "yield"];
  export const RESERVED_METHOD_NAMES: ReadonlySet<string> = new Set([
    ...RUBY_RESERVED_KEYWORDS,
    "_",
    "arg",
    "args",
    "block",
  ]);

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   */
  export function generate<T extends object>(
    owner: T,
    methods: string[],
    options: DelegateOptions = {},
  ): string[] {
    const { to = null, prefix = null, allowNil = null, as = null, signature = null } = options;
    let location = options.location ?? null;
    let nilable = "nilable" in options ? options.nilable : true;

    if (!to) {
      throw new ArgumentError(
        "Delegation needs a target. Supply a keyword argument 'to' (e.g. delegate :hello, to: :greeter).",
      );
    }

    if (prefix === true && typeof to !== "string") {
      throw new TypeError(`no implicit conversion of ${rbModName(rbObjClass(to))} into String`);
    }
    if (prefix === true && /^[^a-z_]/.test(to as string)) {
      throw new ArgumentError(
        "Can only automatically set the delegation prefix when delegating to a method.",
      );
    }

    const methodPrefix = prefix ? String(prefix === true ? to : prefix) : "";

    location ||= callerLocations(1, 1)[0];
    const [file, line] = [location.path, location.lineno];

    let receiver: string;
    if (typeof to !== "string") {
      const name = rbModName(to);
      if (name == null || name === "") {
        throw new ArgumentError(`Can't delegate to anonymous class or module: ${String(to)}`);
      }

      if (safeConstantize(name) !== to) {
        throw new ArgumentError(`Can't delegate to detached class or module: ${name}`);
      }

      receiver = `::${name}`;
    } else {
      receiver = to;
    }
    if (RESERVED_METHOD_NAMES.has(receiver)) receiver = `self.${receiver}`;

    const receiverName = receiver.startsWith("self.") ? receiver.slice("self.".length) : receiver;
    /** @perf 1.2x — PERMANENT */
    const segments = receiverName.split(".");

    const methodNames: string[] = [];
    const enumerable = typeof owner !== "function" && !Object.hasOwn(owner, "constructor");

    let explicitReceiver = false;
    let receiverClass: unknown;
    if (as != null) {
      explicitReceiver = true;
      receiverClass = as.prototype;
    } else if (typeof to !== "string") {
      receiverClass = to;
    } else if (receiver === "self.class") {
      nilable = false;
      receiverClass = (owner as { constructor?: unknown }).constructor;
    }

    for (const method of methods) {
      const methodName = !methodPrefix
        ? method
        : /^is[A-Z]/.test(method)
          ? `is${methodPrefix[0].toUpperCase()}${methodPrefix.slice(1)}${method.slice(2)}`
          : `${methodPrefix}${method[0].toUpperCase()}${method.slice(1)}`;
      methodNames.push(methodName);

      const resolve = (self: Record<string, unknown>): unknown => {
        const _ = receiver.startsWith("::")
          ? constantize(receiver)
          : receiver === "self.class"
            ? rbObjClass(self)
            : receiverValue(owner, self, segments);
        return _ instanceof Promise ? _ : present(_);
      };
      const present = (_: unknown): unknown => {
        if (nilable === false) return _;
        if (_ == null && !Object.hasOwn(NilClass, method)) {
          if (allowNil) return undefined;
          throw DelegationError.nilTarget(methodName, receiver);
        }
        return _;
      };

      if (/[^\]]=$/.test(method)) {
        const attr = method.slice(0, -1);
        const set = _compileAtCallSite(
          function (this: Record<string, unknown>, arg: unknown) {
            const _ = resolve(this);
            if (_ instanceof Promise) {
              new Thread(() => _);
              throw new RuntimeError(`${method} needs ${receiver} loaded; \`await\` it first.`);
            }
            if (_ == null) {
              if (nilable !== false) return;
              throw new NoMethodError(`undefined method '${method}' for nil`);
            }
            (_ as Record<string, unknown>)[attr] = arg;
          },
          file,
          line,
        );
        iseqLocationSetup(set, file, line);
        const reader = Object.getOwnPropertyDescriptor(owner, methodName.slice(0, -1));
        const readerValue = reader?.value as ((this: unknown) => unknown) | undefined;
        Object.defineProperty(owner, methodName.slice(0, -1), {
          configurable: true,
          enumerable,
          get:
            reader?.get ??
            (typeof readerValue === "function"
              ? function (this: unknown) {
                  return readerValue.call(this);
                }
              : undefined),
          set,
        });
        continue;
      }

      const send = function (_: unknown, args: unknown[]): unknown {
        if (_ instanceof Promise) return _.then((loaded) => send(present(loaded), args));
        if (_ == null && nilable !== false)
          return Object.hasOwn(NilClass, method) ? NilClass[method].apply(null, args) : undefined;
        if (!(method in Object(_))) {
          const missing = (_ as Record<string, unknown> | null | undefined)?.[method];
          if (missing === undefined && !rbObjRespondTo(_, method)) {
            throw new NoMethodError(`undefined method '${method}' for ${nameErrMesgReceiver(_)}`);
          }
          return typeof missing === "function" ? missing.apply(_, args) : missing;
        }
        return sendOrRead(_, method, args);
      };
      const awaitable = (_: Promise<unknown>, call: Body) => {
        const then = (...callbacks: Parameters<Promise<unknown>["then"]>) =>
          _.then((loaded) => {
            if (present(loaded) == null) return send(loaded, []);
            const r = read.call({}, loaded);
            const getter = lookupGetter.call(loaded, method);
            if (typeof r !== "function" || "then" in r) return r;
            if (getter && !undecided.has(getter)) return r;
            return (...args: unknown[]) => send(loaded, args);
          }).then(...callbacks);
        return Object.assign(call, { then });
      };
      const body = function (this: Record<string, unknown>, ...args: unknown[]) {
        return send(resolve(this), args);
      };
      let descriptor: PropertyDescriptor | undefined;
      if (signature == null && receiverClass != null) {
        for (let o = receiverClass as object | null; o != null && !descriptor;) {
          descriptor = Object.getOwnPropertyDescriptor(o, method);
          o = Object.getPrototypeOf(o);
        }
        if (!descriptor && explicitReceiver) {
          throw new NameError(
            `undefined method '${method}' for class '${rbModToS(as as new () => unknown)}'`,
            method,
          );
        }
      }
      const read = function (this: Record<string, unknown>, _: unknown): unknown {
        if (_ instanceof Promise) return awaitable(_, (...args) => send(_, args));
        if (_ == null && nilable !== false) return undefined;
        if (!(method in Object(_)) && !rbObjRespondTo(_, method)) {
          throw new NoMethodError(`undefined method '${method}' for ${nameErrMesgReceiver(_)}`);
        }
        return (_ as Record<string, unknown>)[method];
      };
      if (descriptor?.get && undecided.has(descriptor.get)) {
        const get = _compileAtCallSite(
          function (this: Record<string, unknown>) {
            const _ = resolve(this);
            if (_ instanceof Promise) return awaitable(_, (...args) => send(_, args));
            const r = read.call(this, _);
            let target: PropertyDescriptor | undefined;
            for (let o: object | null = _ == null ? null : Object(_); o && !target;) {
              target = Object.getOwnPropertyDescriptor(o, method);
              o = Object.getPrototypeOf(o);
            }
            if (typeof r !== "function" || (target?.get && !undecided.has(target.get))) return r;
            if (Object.getOwnPropertyDescriptor(owner, methodName)?.set) return r.apply(_, []);
            return (...args: unknown[]) => r.apply(_, args);
          },
          file,
          line,
        );
        iseqLocationSetup(get, file, line);
        undecided.add(get);
        Object.defineProperty(owner, methodName, { configurable: true, enumerable, get });
        continue;
      }
      if (descriptor?.get) {
        const get = _compileAtCallSite(
          function (this: Record<string, unknown>) {
            return read.call(this, resolve(this));
          },
          file,
          line,
        );
        iseqLocationSetup(get, file, line);
        Object.defineProperty(owner, methodName, {
          configurable: true,
          enumerable,
          get,
        });
        continue;
      }
      const value = _compileAtCallSite(body, file, line);
      const property = function (this: Record<string, unknown>) {
        const _ = resolve(this);
        return _ instanceof Promise ? read.call(this, _) : send(_, []);
      };
      const methodObject = descriptor?.value;
      if (signature != null) {
        Object.defineProperty(value, "length", {
          value: signature
            .split(",")
            .map((arg) => arg.trim())
            .filter((arg) => /^\w+$/.test(arg)).length,
        });
      } else if (typeof methodObject === "function") {
        Object.defineProperty(value, "length", { value: methodObject.length });
      }
      iseqLocationSetup(value, file, line);
      const writer = Object.getOwnPropertyDescriptor(owner, methodName)?.set;
      if (typeof to === "string" && receiverClass == null && signature == null) {
        const get = _compileAtCallSite(
          function (this: Record<string, unknown>) {
            return read.call(this, resolve(this));
          },
          file,
          line,
        );
        iseqLocationSetup(get, file, line);
        /** @perf 2x — PERMANENT */
        let settled = false;
        /** @perf 15x — PERMANENT */
        let compile: ReturnType<typeof _callSite> | undefined;
        const first = (_: unknown) => {
          compile ??= _callSite(file, line);
          const call = compile((...args: unknown[]) => send(_, args));
          iseqLocationSetup(call, file, line);
          return call;
        };
        const decide = function (this: Record<string, unknown>) {
          if (this === owner) return value;
          const _ = resolve(this);
          if (_ instanceof Promise) return awaitable(_, first(_));
          if (settled && _ != null && _isInherited(_, method) && method in Object(_)) {
            const getter = lookupGetter.call(_, method);
            if (getter === undefined || !undecided.has(getter)) {
              const r = (_ as Record<string, unknown>)[method];
              if (getter || typeof r !== "function") return r;
              return Object.getOwnPropertyDescriptor(owner, methodName)?.set
                ? send(_, [])
                : first(_);
            }
          }
          let target: PropertyDescriptor | undefined;
          let inner: { value: unknown } | undefined;
          for (let o: object | null = _ == null ? null : Object(_); o && !target;) {
            target = Object.getOwnPropertyDescriptor(o, method);
            if (target?.get && undecided.has(target.get)) {
              const innerGet = target.get;
              inner = { value: innerGet.call(_) };
              target = Object.getOwnPropertyDescriptor(o, method);
              if (target?.get === innerGet) {
                const innerValue = inner.value;
                if (typeof innerValue !== "function") return innerValue;
                if (Object.getOwnPropertyDescriptor(owner, methodName)?.set) {
                  return innerValue.apply(_, []);
                }
                return (...args: unknown[]) => innerValue.apply(_, args);
              }
            }
            o = Object.getPrototypeOf(o);
          }
          if (target) {
            settled = true;
            _rememberInherited(_, method);
          }
          const set = Object.getOwnPropertyDescriptor(owner, methodName)?.set;
          if (target && typeof target.value !== "function") {
            Object.defineProperty(owner, methodName, { configurable: true, enumerable, get, set });
            return inner ? inner.value : read.call(this, _);
          }
          if (target) {
            Object.defineProperty(
              owner,
              methodName,
              set
                ? {
                    configurable: true,
                    enumerable,
                    get: _compileAtCallSite(property, file, line),
                    set,
                  }
                : { configurable: true, enumerable, writable: true, value },
            );
          }
          if (
            !target &&
            (_ != null || (method in Object.prototype && Object.hasOwn(NilClass, method))) &&
            !set
          )
            return value;
          if (inner) {
            const innerValue = inner.value as (...args: unknown[]) => unknown;
            if (set) return innerValue.apply(_, []);
            return (...args: unknown[]) => innerValue.apply(_, args);
          }
          if (set || !target) return send(_, []);
          return first(_);
        };
        const decideAtCallSite = _compileAtCallSite(decide, file, line);
        iseqLocationSetup(decideAtCallSite, file, line);
        undecided.add(decideAtCallSite);
        Object.defineProperty(owner, methodName, {
          configurable: true,
          enumerable,
          get: writer ? _compileAtCallSite(property, file, line) : decideAtCallSite,
          set: writer,
        });
        continue;
      }
      Object.defineProperty(
        owner,
        methodName,
        writer
          ? {
              configurable: true,
              enumerable,
              get: _compileAtCallSite(property, file, line),
              set: writer,
            }
          : { configurable: true, enumerable, writable: true, value },
      );
    }

    return methodNames;
  }

  /** @noRailsEquivalent PERMANENT */
  function _compileAtCallSite(body: Body, file: string, line: number): Body {
    return _callSite(file, line)(body);
  }

  /** @noRailsEquivalent PERMANENT */
  type Body = (this: Record<string, unknown>, ...args: unknown[]) => unknown;

  /** @noRailsEquivalent PERMANENT */
  function _callSite(file: string, line: number): (body: Body) => Body {
    try {
      return new Function(
        "body",
        `${"\n".repeat(Math.max(0, line - 3))}return function (...args) { return body.apply(this, args); };\n//# sourceURL=${file.replace(/[^/]*$/, "./$&")}`,
      ) as (body: Body) => Body;
    } catch (e) {
      if (!(e instanceof EvalError)) throw e;
      return (body) =>
        function (this: Record<string, unknown>, ...args: unknown[]) {
          return body.apply(this, args);
        };
    }
  }

  /** @noRailsEquivalent PERMANENT */
  export interface DelegateMissingToOptions {
    allowNil?: boolean;
    nilTargetClasses?: () => readonly { prototype: object }[];
  }

  const methodMissingLayers = new WeakSet<object>();

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   * @inventedArm if — PERMANENT
   */
  export function generateMethodMissing(
    owner: { prototype: object },
    target: string,
    { allowNil, nilTargetClasses }: DelegateMissingToOptions = {},
  ): void {
    if (RESERVED_METHOD_NAMES.has(target) || target === "__target") target = `self.${target}`;

    const targetName = target.startsWith("self.") ? target.slice("self.".length) : target;
    let parent = Object.getPrototypeOf(owner.prototype) as object;
    if (methodMissingLayers.has(parent)) parent = Object.getPrototypeOf(parent) as object;

    Object.defineProperty(owner.prototype, "respondToMissing", {
      configurable: true,
      writable: true,
      value(this: Record<string, unknown>, name: string, includePrivate = false): boolean {
        if (name === "marshal_dump" || name === "_dump") return false;
        if (rbObjRespondTo(this[targetName], name)) return true;
        let sup: unknown;
        for (let o: object | null = parent; o && sup === undefined; o = Object.getPrototypeOf(o)) {
          sup = Object.getOwnPropertyDescriptor(o, "respondToMissing")?.value;
        }
        return typeof sup === "function" ? sup.call(this, name, includePrivate) : false;
      },
    });
    rbClearMethodCache();

    const layer = new Proxy(Object.create(parent) as object, {
      get(obj, prop, receiver) {
        if (
          prop in obj ||
          typeof prop === "symbol" ||
          prop.startsWith("_") ||
          prop === "then" ||
          KERNEL_METHODS.has(prop) ||
          Object.hasOwn(receiver, "constructor")
        ) {
          return Reflect.get(obj, prop, receiver);
        }
        const __target = (receiver as Record<string, unknown>)[targetName];
        if (__target instanceof Promise) {
          new Thread(() => __target);
          throw new RuntimeError(`${prop} needs ${targetName} loaded; \`await\` it first.`);
        }
        if (__target == null && !rbObjRespondTo(null, prop)) {
          if (allowNil && nilTargetClasses) {
            let answered: PropertyDescriptor | undefined;
            for (const klass of nilTargetClasses()) {
              for (
                let p: object | null = klass.prototype;
                p && !answered;
                p = Object.getPrototypeOf(p)
              ) {
                answered = Object.getOwnPropertyDescriptor(p, prop);
              }
              if (answered) break;
            }
            return answered === undefined || typeof answered.value === "function"
              ? () => null
              : null;
          }
          if (allowNil) return undefined;
          throw DelegationError.nilTarget(prop, target);
        }
        if (__target == null) return (...args: unknown[]) => rbFSend(null, prop, ...args);
        if (!rbObjRespondTo(__target, prop)) {
          const sup = Reflect.get(obj, prop, receiver);
          if (sup !== undefined) return sup;
          if (PROTOCOL_PROBES.has(prop)) return undefined;
          return () => {
            throw new NoMethodError(
              `undefined method '${prop}' for an instance of ${rbModName(
                (receiver as object).constructor,
              )}`,
            );
          };
        }
        const value = (__target as Record<string, unknown>)[prop];
        return typeof value === "function" ? value.bind(__target) : value;
      },
      set(obj, prop, value, receiver) {
        if (
          typeof prop === "symbol" ||
          prop.startsWith("_") ||
          prop in obj ||
          prop === targetName
        ) {
          return Reflect.set(obj, prop, value, receiver);
        }
        const __target = (receiver as Record<string, unknown>)[targetName];
        if (__target == null || !rbObjRespondTo(__target, `${prop}=`)) {
          return Reflect.set(obj, prop, value, receiver);
        }
        (__target as Record<string, unknown>)[prop] = value;
        return true;
      },
    });
    methodMissingLayers.add(layer);
    Object.setPrototypeOf(owner.prototype, layer);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Delegation, null, "ActiveSupport::Delegation"],
  [() => DelegationError, null, "ActiveSupport::DelegationError"],
]);
