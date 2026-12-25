import { Hash, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { eachSlice } from "@blazetrails/ruby-compat/enumerable";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import type { Block } from "@blazetrails/redis-client";
import { Arrays } from "./commands/arrays.js";
import { Bitmaps } from "./commands/bitmaps.js";
import { Bless } from "./commands/bless.js";
import { Cluster } from "./commands/cluster.js";
import { Connection } from "./commands/connection.js";
import { Geo } from "./commands/geo.js";
import { Hashes } from "./commands/hashes.js";
import { HyperLogLog } from "./commands/hyper-log-log.js";
import { Keys } from "./commands/keys.js";
import { Lists } from "./commands/lists.js";
import { Pubsub } from "./commands/pubsub.js";
import { Scripting } from "./commands/scripting.js";
import { Server } from "./commands/server.js";
import { Sets } from "./commands/sets.js";
import { SortedSets } from "./commands/sorted-sets.js";
import { Strings } from "./commands/strings.js";
import { Transactions } from "./commands/transactions.js";

/** @noRailsEquivalent PERMANENT */
export interface CommandHost {
  sendCommand<T = unknown>(command: unknown[], block?: Block | null): Promise<T>;
  sendBlockingCommand<T = unknown>(
    command: unknown[],
    timeout: number | null,
    block?: Block | null,
  ): Promise<T>;
}

/** @noRailsEquivalent PERMANENT */
export type AllCommands = Included<typeof Commands> &
  Included<typeof Arrays> &
  Included<typeof Bitmaps> &
  Included<typeof Bless> &
  Included<typeof Cluster> &
  Included<typeof Connection> &
  Included<typeof Geo> &
  Included<typeof Hashes> &
  Included<typeof HyperLogLog> &
  Included<typeof Keys> &
  Included<typeof Lists> &
  Included<typeof Pubsub> &
  Included<typeof Scripting> &
  Included<typeof Server> &
  Included<typeof Sets> &
  Included<typeof SortedSets> &
  Included<typeof Strings> &
  Included<typeof Transactions>;

/** @noRailsEquivalent PERMANENT */
export type Key = string | Uint8Array;

export const Boolify = (value: unknown): boolean | null => (value == null ? null : value !== 0);

export const BoolifySet = (value: unknown): unknown => {
  if (value === "OK") return true;
  if (value == null) return false;
  return value;
};

export const Hashify = (value: unknown): unknown => {
  if (
    value instanceof Map ||
    (value !== null && typeof value === "object" && !Array.isArray(value))
  )
    return value;
  if (Array.isArray(value)) return Object.fromEntries(eachSlice(value, 2));
  return value;
};

export const Pairify = (value: unknown): unknown => {
  if (!Array.isArray(value)) return value;

  if (Array.isArray(value[0])) {
    return value;
  } else {
    return [...eachSlice(value, 2)];
  }
};

export const Floatify = (value: unknown): unknown => {
  if (value === "inf") return Infinity;
  if (value === "-inf") return -Infinity;
  if (value === "nan") return NaN;
  if (typeof value === "string") return kernelFloat(value);
  return value;
};

export const FloatifyPair = (pair: unknown): unknown => {
  if (pair == null) return null;

  const [first, score] = pair as [unknown, unknown];
  return [first, Floatify(score)];
};

export const FloatifyPairs = (value: unknown): unknown => {
  if (!Array.isArray(value)) return value;

  if (Array.isArray(value[0])) {
    return typeof (value[0] as unknown[]).at(-1) === "string" ? value.map(FloatifyPair) : value;
  } else {
    return [...eachSlice(value, 2)].map(FloatifyPair);
  }
};

export const HashifyArrayInfo = (value: unknown): unknown => {
  const reply = Hashify(value);
  if (!(reply !== null && typeof reply === "object" && !Array.isArray(reply))) return reply;

  for (const [field, fieldValue] of Object.entries(reply)) {
    if (field.startsWith("avg-")) (reply as Record<string, unknown>)[field] = Floatify(fieldValue);
  }
  return reply;
};

export const HashifyInfo = (reply: string): Record<string, string> => {
  const lines = reply.split("\r\n").filter((line) => !/^(#|$)/.test(line));
  return Object.fromEntries(
    lines
      .map((line) => {
        const index = line.indexOf(":");
        return index === -1 ? [line] : [line.slice(0, index), line.slice(index + 1)];
      })
      .filter((pair) => pair != null),
  );
};

export const HashifyClusterSlotStats = (reply: unknown): unknown[] =>
  (reply as unknown[]).map((pair) => {
    const [slot, metrics] = pair as [unknown, unknown];
    return [
      slot,
      metrics !== null && typeof metrics === "object" && !Array.isArray(metrics)
        ? metrics
        : Object.fromEntries(eachSlice(metrics as unknown[], 2)),
    ];
  });

export const HashifyFunctionList = (reply: unknown): unknown =>
  (reply as Record<string, unknown>[]).map((library) => {
    if (!rbObjIsKindOf(library, Hash))
      library = Object.fromEntries(eachSlice(library as unknown as unknown[], 2));
    library["functions"] = (library["functions"] as unknown[]).map((func) =>
      rbObjIsKindOf(func, Hash) ? func : Object.fromEntries(eachSlice(func as unknown[], 2)),
    );
    return library;
  });

export const HashifyFunctionStats = (reply: unknown): unknown => {
  if (!rbObjIsKindOf(reply, Hash)) reply = Object.fromEntries(eachSlice(reply as unknown[], 2));

  const running = (reply as Record<string, unknown>)["running_script"];
  if (Array.isArray(running))
    (reply as Record<string, unknown>)["running_script"] = Object.fromEntries(
      eachSlice(running, 2),
    );

  let engines = (reply as Record<string, unknown>)["engines"];
  if (!rbObjIsKindOf(engines, Hash))
    engines = Object.fromEntries(eachSlice(engines as unknown[], 2));
  (reply as Record<string, unknown>)["engines"] = Object.fromEntries(
    Object.entries(engines as Record<string, unknown>).map(([k, stats]) => [
      k,
      rbObjIsKindOf(stats, Hash) ? stats : Object.fromEntries(eachSlice(stats as unknown[], 2)),
    ]),
  );

  return reply;
};

export const Noop = (reply: unknown): unknown => reply;

export const Commands = {
  Boolify,
  BoolifySet,
  Hashify,
  HashifyFunctionList,
  HashifyFunctionStats,
  Pairify,
  Floatify,
  FloatifyPair,
  FloatifyPairs,
  HashifyArrayInfo,
  HashifyInfo,
  HashifyClusterSlotStats,
  Noop,

  call(this: CommandHost, ...command: unknown[]): Promise<unknown> {
    const block = rbBlockGivenP(command.at(-1)) ? (command.pop() as Block) : undefined;
    return this.sendCommand(command, block);
  },

  sentinel(this: CommandHost, subcommand: string, ...args: unknown[]): Promise<unknown> {
    subcommand = String(subcommand).toLowerCase();
    return this.sendCommand(["sentinel", subcommand, ...args], (reply) => {
      if (subcommand === "get-master-addr-by-name") {
        return reply;
      } else {
        if (Array.isArray(reply)) {
          if (reply.length === 0) {
            return reply;
          } else {
            if (Array.isArray(reply[0])) return reply.map(Hashify);
            if (reply[0] !== null && typeof reply[0] === "object") return reply;
            return Hashify(reply);
          }
        } else {
          return reply;
        }
      }
    });
  },

  /** @internal */
  methodMissing(this: CommandHost, name: string, ...command: unknown[]): Promise<unknown> {
    name = name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
    return this.sendCommand([name, ...command]);
  },
};

include(Commands, Arrays);
include(Commands, Bitmaps);
include(Commands, Bless);
include(Commands, Cluster);
include(Commands, Connection);
include(Commands, Geo);
include(Commands, Hashes);
include(Commands, HyperLogLog);
include(Commands, Keys);
include(Commands, Lists);
include(Commands, Pubsub);
include(Commands, Scripting);
include(Commands, Server);
include(Commands, Sets);
include(Commands, SortedSets);
include(Commands, Strings);
include(Commands, Transactions);
