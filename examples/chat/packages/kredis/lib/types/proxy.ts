import {
  extractOptionsBang,
  include,
  isBlank,
  IsolatedExecutionState,
  threadMattrAccessor,
  threadMattrKey,
  underscore,
} from "@blazetrails/activesupport";
import type { Redis } from "@blazetrails/redis";
import type { MultiConnection } from "@blazetrails/redis/pipeline";
import { flatten } from "@blazetrails/ruby-compat/array";
import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { block as rbBlock, Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { methodMissingPrototype } from "@blazetrails/ruby-compat/method-missing-proxy";
import { rbFSend, rbInspect } from "@blazetrails/ruby-compat/object";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";
import { Kredis } from "../namespaces.js";
import { Failsafe } from "./proxy/failsafe.js";

const SPLAT_COMMANDS = [
  "ardel",
  "ardelrange",
  "arinsert",
  "armget",
  "armset",
  "arring",
  "arset",
  "auth",
  "bitop",
  "call",
  "client",
  "cluster",
  "config",
  "debug",
  "del",
  "exists",
  "ftAggregate",
  "ftDictadd",
  "ftDictdel",
  "ftProfile",
  "hdel",
  "hexpiretime",
  "hgetdel",
  "himportPrepare",
  "himportSet",
  "hmget",
  "hmset",
  "hpersist",
  "hpexpiretime",
  "hpttl",
  "hset",
  "httl",
  "info",
  "isExists",
  "isSadd",
  "isSrem",
  "mappedHmget",
  "mappedMget",
  "mget",
  "mset",
  "msetnx",
  "object",
  "pfcount",
  "pfmerge",
  "pubsub",
  "sadd",
  "script",
  "sdiff",
  "sdiffstore",
  "sentinel",
  "sexpiretime",
  "sinter",
  "sinterstore",
  "smismember",
  "spersist",
  "spexpiretime",
  "spttl",
  "srem",
  "sttl",
  "sunion",
  "sunionstore",
  "unlink",
  "xack",
  "xdel",
  "zmscore",
];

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
    const last = args.at(-1);
    const command = (this.redis() as unknown as Record<string, { length: number } | undefined>)[
      method
    ];
    const positional =
      !(method in this.redis()) ||
      args.length < (command?.length ?? 0) ||
      SPLAT_COMMANDS.includes(method) ||
      (method === "hsetex" && args.length === 1) ||
      (method === "jsonMset" && args.length % 3 !== 0) ||
      (["jsonArrappend", "jsonArrinsert"].includes(method) &&
        !(
          rbObjIsKindOf(last, Hash) &&
          Object.keys(last as object).length === 1 &&
          "raw" in (last as object) &&
          [undefined, null, true, false].includes((last as { raw?: boolean | null }).raw)
        ));
    const options = Object.entries(positional ? {} : extractOptionsBang(args)).filter(
      ([_k, v]) => !isBlank(v),
    );
    const kwargs =
      options.length > 0 ? Object.fromEntries(options.map(([k, v]) => [`:${k}`, v])) : null;
    args = flatten(args).filter((arg) => !isBlank(arg));

    return {
      message: chomp(
        `${underscore(method.replace(/^is([A-Z].*)$/, "$1?")).toUpperCase()} ${this.key} ${args.length > 0 ? rbInspect(args) : ""} ${kwargs ? rbInspect(kwargs) : ""}`,
      ),
    };
  }
}

methodMissingPrototype(Proxy, { delegate: () => null });

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Proxy, null, "Kredis::Types::Proxy"]]);
