import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { KERNEL_METHODS } from "@blazetrails/ruby-compat/method-missing-proxy";
import {
  basicObjRespondTo,
  rbFSend,
  rbInspect,
  rbObjAsString,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { Type } from "../type.js";

export interface Actor {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [forwarded: string]: any;
}

export class Actor extends Type<string> {
  static isWrappable(actor: unknown): boolean {
    if (actor == null) return false;
    return rbObjRespondTo(actor, "flipperId");
  }

  readonly actor: unknown;

  /** @inventedArm if — PERMANENT */
  constructor(actor: unknown) {
    super();
    if (actor == null) throw new ArgumentError("actor cannot be nil");

    if (!rbObjRespondTo(actor, "flipperId")) {
      throw new ArgumentError(`${rbInspect(actor)} must respond to flipper_id, but does not`);
    }

    this.actor = actor;
    const { flipperId } = actor as { flipperId: unknown };
    this._value = rbObjAsString(
      typeof flipperId === "function" ? (flipperId.call(actor) as unknown) : flipperId,
    );
  }

  isRespondTo(...args: [name: string, includeAll?: boolean]): boolean {
    return basicObjRespondTo(this, args[0]) || rbObjRespondTo(this.actor, args[0]);
  }

  methodMissing(name: string, ...args: unknown[] | [...unknown[], () => unknown]): unknown {
    return rbFSend(this.actor, name, ...args);
  }
}

Object.setPrototypeOf(
  Actor.prototype,
  new Proxy(Object.create(Type.prototype) as object, {
    get(target, name, receiver: Actor) {
      if (
        typeof name === "symbol" ||
        Reflect.has(target, name) ||
        KERNEL_METHODS.has(name) ||
        !Object.hasOwn(receiver, "actor") ||
        !rbObjRespondTo(receiver.actor, name)
      ) {
        return Reflect.get(target, name, receiver) as unknown;
      }
      const actor = receiver.actor as Record<string, unknown>;
      if (typeof actor[name] !== "function") return receiver.methodMissing(name);
      return (...args: unknown[]) => receiver.methodMissing(name, ...args);
    },
    set(target, name, value, receiver: Actor) {
      if (typeof name === "symbol" || !Object.hasOwn(receiver, "actor")) {
        return Reflect.set(target, name, value, receiver);
      }
      receiver.methodMissing(`${name}=`, value);
      return true;
    },
  }),
);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Actor, null, "Flipper::Types::Actor"]]);
