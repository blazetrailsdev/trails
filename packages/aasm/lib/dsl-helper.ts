import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbFSend, rbObjIsProc } from "@blazetrails/ruby-compat/object";
import type { Callback, CallbackFunction } from "./namespaces.js";

export class Proxy {
  options: Record<string, unknown>;
  private _validKeys: readonly string[];
  private _source: object;

  constructor(options: object, validKeys: readonly string[], source: object) {
    this._validKeys = validKeys;
    this._source = source;

    this.options = options as Record<string, unknown>;

    return new globalThis.Proxy(this, {
      get(target, prop, receiver) {
        if (Reflect.has(target, prop) || typeof prop === "symbol" || prop === "then") {
          return Reflect.get(target, prop, receiver) as unknown;
        }
        if (!target._validKeys.includes(prop) && Reflect.has(target._source, prop)) {
          const member: unknown = Reflect.get(target._source, prop);
          if (typeof member !== "function") return member ?? null;
        }
        return (...args: unknown[]) => target.methodMissing(prop, ...args);
      },
    });
  }

  /** @returnsUnknown PERMANENT */
  methodMissing(name: string, ...args: unknown[] | [...unknown[], CallbackFunction]): unknown {
    if (this._validKeys.includes(name)) {
      const block = rbObjIsProc(args.at(-1)) ? args.pop() : null;
      this.options[name] = rbFArray(this.options[name] ?? null);
      if (block) (this.options[name] as unknown[]).push(block);
      return (this.options[name] = [...(this.options[name] as unknown[]), ...args]);
    } else {
      return rbFSend(this._source, name, ...args);
    }
  }
}

/** @noRailsEquivalent PERMANENT */
export type Dsl<Source, Keys extends string, Record_ = object> = Source & {
  [Key in Keys]: (...callbacks: Callback<Record_>[]) => Callback<Record_>[];
};

export const DslHelper = {
  Proxy,

  addOptionsFromDsl<T extends object>(
    this: object,
    options: T,
    validKeys: readonly string[],
    block: { block(dsl: object): unknown }["block"],
  ): T {
    const proxy = new Proxy(options, validKeys, this);
    block(proxy);
    return proxy.options as T;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => DslHelper, null, "AASM::DslHelper"],
  [() => Proxy, null, "AASM::DslHelper::Proxy"],
]);
