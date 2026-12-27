import {
  extractOptionsBang,
  include,
  isBlank,
  IsolatedExecutionState,
  threadMattrAccessor,
  threadMattrKey,
} from "@blazetrails/activesupport";
import type { Redis } from "@blazetrails/redis";
import type { MultiConnection } from "@blazetrails/redis/pipeline";
import { flatten } from "@blazetrails/ruby-compat/array";
import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { block as rbBlock } from "@blazetrails/ruby-compat/hash";
import { methodMissingPrototype } from "@blazetrails/ruby-compat/method-missing-proxy";
import { rbFSend, rbInspect } from "@blazetrails/ruby-compat/object";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";
import { Kredis } from "../namespaces.js";
import { Failsafe } from "./proxy/failsafe.js";

type Commands = Omit<Redis, "multi" | "watch" | "unwatch" | "inspect" | "methodMissing">;

/** @noRailsEquivalent PERMANENT */
export type KeyedCommands = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [K in keyof Commands]: Commands[K] extends (key: any, ...args: infer A) => Promise<infer T>
    ? (...args: A) => Promise<T | null>
    : never;
};

export interface Proxy extends KeyedCommands, Failsafe {}

export class Proxy {
  static readonly Failsafe = Failsafe;

  declare static pipeline: MultiConnection | null;
  declare pipeline: MultiConnection | null;

  key: string;
  /** @internal */
  _redis: Redis;

  static {
    include(this, Failsafe);
    threadMattrAccessor.call(this, "pipeline");
  }

  constructor(redis: Redis, key: string, options: Record<string, unknown> = {}) {
    this._redis = redis;
    this.key = key;
    for (const [key, value] of Object.entries(options)) {
      (this as unknown as Record<string, unknown>)[key] = value;
    }
  }

  /** @inventedArm fork — PERMANENT */
  multi(...args: [...args: unknown[], block: () => unknown]): Promise<unknown[] | null> {
    const block = args.pop() as () => unknown;
    return rbFSend(this.redis(), "multi", ...args, (pipeline: MultiConnection) =>
      IsolatedExecutionState.fork(threadMattrKey(Proxy, "pipeline"), () =>
        rbEnsure(
          () => {
            this.pipeline = pipeline;
            return block();
          },
          () => {
            this.pipeline = null;
          },
        ),
      ),
    ) as Promise<unknown[] | null>;
  }

  watch(block: () => unknown): Promise<unknown> {
    return this.redis().watch(
      this.key,
      rbBlock(() => block()),
    );
  }

  unwatch(): Promise<string> {
    return this.redis().unwatch();
  }

  methodMissing(method: string, ...args: unknown[]): Promise<unknown> {
    return Kredis.instrument("proxy", this.logMessage(method, ...args), () =>
      this.failsafe(() => rbFSend(this.redis(), method, this.key, ...args)),
    );
  }

  /** @internal */
  redis(): Redis {
    return (this.pipeline as Redis | null) ?? this._redis;
  }

  /** @internal */
  logMessage(method: string, ...args: unknown[]): { message: string } {
    const options = Object.entries(extractOptionsBang(args)).filter(([_k, v]) => !isBlank(v));
    const kwargs =
      options.length > 0 ? Object.fromEntries(options.map(([k, v]) => [`:${k}`, v])) : null;
    args = flatten(args).filter((arg) => !isBlank(arg));

    return {
      message: chomp(
        `${method.toUpperCase()} ${this.key} ${args.length > 0 ? rbInspect(args) : ""} ${kwargs ? rbInspect(kwargs) : ""}`,
      ),
    };
  }
}

methodMissingPrototype(Proxy, { delegate: () => null });

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Proxy, null, "Kredis::Types::Proxy"]]);
