import { delegate } from "@blazetrails/activesupport";
import { PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import { rbFSend, rbObjClass, rbProcCall } from "@blazetrails/ruby-compat/object";
import { Counter } from "./counter.js";
import { Cycle } from "./cycle.js";
import { Enum } from "./enum.js";
import { Flag } from "./flag.js";
import { Hash } from "./hash.js";
import { List } from "./list.js";
import type { Proxying } from "./proxying.js";
import type { Proxy as KredisProxy } from "./proxy.js";
import { Scalar } from "./scalar.js";
import { Set } from "./set.js";
import { Slots } from "./slots.js";
import { UniqueList } from "./unique-list.js";

const AFTER_CHANGE_OPERATIONS = new Map<unknown, readonly string[]>([
  [Counter, ["increment", "decrement", "reset"]],
  [Cycle, ["next", "reset"]],
  [Enum, ["setValue", "reset"]],
  [Flag, ["mark", "remove"]],
  [Hash, ["update", "delete", "set", "remove"]],
  [List, ["remove", "prepend", "append", "push"]],
  [Scalar, ["setValue", "clear"]],
  [Set, ["add", "push", "remove", "replace", "take", "clear"]],
  [Slots, ["reserve", "release", "reset"]],
  [UniqueList, ["remove", "prepend", "append", "push"]],
]);

export class CallbacksProxy<T extends Proxying | KredisProxy = Proxying> {
  static readonly AFTER_CHANGE_OPERATIONS = AFTER_CHANGE_OPERATIONS;

  readonly type: T;
  /** @internal */
  _callback: unknown;

  constructor(type: T, callback: unknown) {
    this.type = type;
    this._callback = callback;
    return new Proxy(this, {
      get(target, prop, receiver) {
        if (typeof prop === "symbol" || PROTOCOL_PROBES.has(prop) || Reflect.has(target, prop)) {
          return Reflect.get(target, prop, receiver);
        }
        const value = Reflect.get(target.type, prop);
        if (value !== undefined && typeof value !== "function") return value;
        return (...args: unknown[]) => target.methodMissing(prop, ...args);
      },
    });
  }

  async methodMissing(
    method: string,
    ...args: [...args: unknown[], block: (...args: unknown[]) => unknown] | unknown[]
  ): Promise<unknown> {
    const result = await rbFSend(this.type, method, ...args);
    await this.invokeSuitableAfterChangeCallbackFor(method);
    return result;
  }

  /** @internal */
  async invokeSuitableAfterChangeCallbackFor(method: string): Promise<void> {
    if (AFTER_CHANGE_OPERATIONS.get(rbObjClass(this.type))?.includes(method)) {
      await rbProcCall(this._callback, this.type);
    }
  }
}

delegate.call(CallbacksProxy.prototype, "toString", { to: "type" });

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CallbacksProxy, null, "Kredis::Types::CallbacksProxy"]]);
