import { include, type Included } from "@blazetrails/ruby-compat/include";
import { eachSlice } from "@blazetrails/ruby-compat/enumerable";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import type { Block } from "./client.js";
import { Connection } from "./commands/connection.js";
import { Hashes } from "./commands/hashes.js";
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
  sendCommand<T = unknown>(command: unknown[], block?: Block): Promise<T>;
  sendBlockingCommand<T = unknown>(
    command: unknown[],
    timeout: number | null,
    block?: Block,
  ): Promise<T>;
}

/** @noRailsEquivalent PERMANENT */
export type AllCommands = Included<typeof Commands> &
  Included<typeof Connection> &
  Included<typeof Hashes> &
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

export const Noop = (reply: unknown): unknown => reply;

export const Commands = {
  Boolify,
  BoolifySet,
  Hashify,
  Pairify,
  Floatify,
  FloatifyPair,
  FloatifyPairs,
  HashifyInfo,
  Noop,

  call(this: CommandHost, ...command: unknown[]): Promise<unknown> {
    return this.sendCommand(command);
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

include(Commands, Connection);
include(Commands, Hashes);
include(Commands, Keys);
include(Commands, Lists);
include(Commands, Pubsub);
include(Commands, Scripting);
include(Commands, Server);
include(Commands, Sets);
include(Commands, SortedSets);
include(Commands, Strings);
include(Commands, Transactions);
