import { Hash, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { eachSlice } from "@blazetrails/ruby-compat/enumerable";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { Range } from "@blazetrails/ruby-compat/range";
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
import { Json } from "./commands/modules/json.js";
import { Search } from "./commands/modules/search.js";
import { Pubsub } from "./commands/pubsub.js";
import { Scripting } from "./commands/scripting.js";
import { Server } from "./commands/server.js";
import { Sets } from "./commands/sets.js";
import { SortedSets } from "./commands/sorted-sets.js";
import { Streams } from "./commands/streams.js";
import { Strings } from "./commands/strings.js";
import { Transactions } from "./commands/transactions.js";
import { VectorSets } from "./commands/vector-sets.js";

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
  Included<typeof Json> &
  Included<typeof Pubsub> &
  Included<typeof Scripting> &
  Included<typeof Search> &
  Included<typeof Server> &
  Included<typeof Sets> &
  Included<typeof SortedSets> &
  Included<typeof Streams> &
  Included<typeof Strings> &
  Included<typeof Transactions> &
  Included<typeof VectorSets>;

/** @noRailsEquivalent PERMANENT */
export type Key = string | Uint8Array;

export const Boolify = (value: unknown): boolean | null => (value == null ? null : value !== 0);

export const BoolifyBoolean = (value: unknown): unknown => {
  if (value === true || value === false || value == null) {
    return value;
  } else {
    return value !== 0;
  }
};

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

export const FloatifyArray = (value: unknown): unknown => {
  if (!Array.isArray(value)) return value;

  return typeof value[0] === "string" ? value.map(Floatify) : value;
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

export const HashifyVectorEmbeddingRaw = (reply: unknown): unknown => {
  if (!Array.isArray(reply)) return reply;

  const result: Record<string, unknown> = {
    quantization: reply[0],
    raw: reply[1],
    l2: Floatify(reply[2]),
  };
  if (reply.length > 3) result["range"] = Floatify(reply[3]);
  return result;
};

export const HashifyVectorScores = (reply: unknown): unknown => {
  if (rbObjIsKindOf(reply, Hash)) {
    return reply;
  } else if (Array.isArray(reply)) {
    return Object.fromEntries(
      [...eachSlice(reply, 2)].map(([name, score]) => [name, Floatify(score)]),
    );
  } else {
    return reply;
  }
};

export const HashifyVectorScoresWithAttribs = (reply: unknown): unknown => {
  if (rbObjIsKindOf(reply, Hash)) {
    return reply;
  } else if (Array.isArray(reply)) {
    return Object.fromEntries(
      [...eachSlice(reply, 3)].map(([name, score, attrs]) => [name, [Floatify(score), attrs]]),
    );
  } else {
    return reply;
  }
};

export const HashifyVectorLinksWithScores = (reply: unknown): unknown => {
  if (!Array.isArray(reply)) return reply;

  return reply.map(HashifyVectorScores);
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

export const HashifyStreams = (reply: unknown): Record<string, unknown[]> => {
  if (reply == null) {
    return {};
  } else {
    return Object.fromEntries(
      (rbObjIsKindOf(reply, Hash) ? Object.entries(reply) : (reply as [string, unknown][])).map(
        ([key, entries]) => [key, HashifyStreamEntries(entries)],
      ),
    );
  }
};

export const HashifyStreamEntries = (reply: unknown): unknown[] =>
  (reply as ([string, unknown[] | null, ...unknown[]] | null)[])
    .filter((entry) => entry != null)
    .map(([entryId, values, ...claimInfo]) => [
      entryId,
      values == null ? null : Object.fromEntries(eachSlice(values, 2)),
      ...claimInfo,
    ]);

export const HashifyStreamAutoclaim = (reply: unknown): Record<string, unknown> => {
  const [next, entries, deleted] = reply as [
    string,
    ([string, unknown[]] | null)[],
    (string[] | null)?,
  ];
  return {
    next,
    entries: entries
      .filter((entry) => entry != null)
      .map(([entry, values]) => [entry, Object.fromEntries(eachSlice(values, 2))]),
    deleted: deleted ?? [],
  };
};

export const HashifyStreamAutoclaimJustId = (reply: unknown): Record<string, unknown> => {
  const [next, entries, deleted] = reply as [string, string[], (string[] | null)?];
  return {
    next,
    entries,
    deleted: deleted ?? [],
  };
};

export const HashifyStreamPendings = (reply: unknown): Record<string, unknown> => {
  const [size, minEntryId, maxEntryId, consumers] = reply as [
    number,
    string | null,
    string | null,
    [string, string][] | null,
  ];
  return {
    size,
    min_entry_id: minEntryId,
    max_entry_id: maxEntryId,
    consumers: consumers == null ? {} : Object.fromEntries(consumers),
  };
};

export const HashifyStreamPendingDetails = (reply: unknown): Record<string, unknown>[] =>
  (reply as unknown[][]).map((arr) => ({
    entry_id: arr[0],
    consumer: arr[1],
    elapsed: arr[2],
    count: arr[3],
  }));

export const HashifyClusterNodeInfo = (str: string): Record<string, unknown> => {
  const arr = str.trim().split(/\s+/);
  const slots = arr[8] == null || arr[8].startsWith("[") ? null : arr[8];
  const [firstSlot = null, lastSlot = null] = slots?.split("-") ?? [];
  return {
    node_id: arr[0],
    ip_port: arr[1],
    flags: arr[2].split(","),
    master_node_id: arr[3],
    ping_sent: arr[4],
    pong_recv: arr[5],
    config_epoch: arr[6],
    link_state: arr[7],
    slots: firstSlot == null ? null : new Range(firstSlot, lastSlot ?? firstSlot),
  };
};

export const HashifyClusterSlots = (reply: unknown): Record<string, unknown>[] =>
  (reply as [number, number, ...[string, number, string][]][]).map((arr) => {
    const [firstSlot, lastSlot, node, ...rest] = arr;
    const master = { ip: node[0], port: node[1], node_id: node[2] };
    const replicas = rest.map((r) => ({ ip: r[0], port: r[1], node_id: r[2] }));
    return {
      start_slot: firstSlot,
      end_slot: lastSlot,
      master,
      replicas,
    };
  });

export const HashifyClusterNodes = (reply: unknown): Record<string, unknown>[] =>
  stringSplit(reply as string, /[\r\n]+/).map((str) => HashifyClusterNodeInfo(str));

export const HashifyClusterSlaves = (reply: unknown): Record<string, unknown>[] =>
  (reply as string[]).map((str) => HashifyClusterNodeInfo(str));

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

export const HashifyHotkeys = (reply: unknown): unknown => {
  if (!Array.isArray(reply)) return reply;

  const hash = Hashify(reply[0]) as Record<string, unknown>;
  for (const field of ["by-cpu-time-us", "by-net-bytes"]) {
    if (Object.hasOwn(hash, field)) hash[field] = Pairify(hash[field]);
  }
  return hash;
};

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
  BoolifyBoolean,
  BoolifySet,
  Hashify,
  Pairify,
  Floatify,
  FloatifyArray,
  FloatifyPair,
  FloatifyPairs,
  HashifyArrayInfo,
  HashifyVectorEmbeddingRaw,
  HashifyVectorScores,
  HashifyVectorScoresWithAttribs,
  HashifyVectorLinksWithScores,
  HashifyInfo,
  HashifyStreams,
  HashifyStreamEntries,
  HashifyStreamAutoclaim,
  HashifyStreamAutoclaimJustId,
  HashifyStreamPendings,
  HashifyStreamPendingDetails,
  HashifyClusterNodeInfo,
  HashifyClusterSlots,
  HashifyClusterNodes,
  HashifyClusterSlaves,
  HashifyClusterSlotStats,
  HashifyHotkeys,
  HashifyFunctionList,
  HashifyFunctionStats,
  Noop,
  Json,
  Search,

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
include(Commands, Json);
include(Commands, Pubsub);
include(Commands, Scripting);
include(Commands, Search);
include(Commands, Server);
include(Commands, Sets);
include(Commands, SortedSets);
include(Commands, Streams);
include(Commands, Strings);
include(Commands, Transactions);
include(Commands, VectorSets);
