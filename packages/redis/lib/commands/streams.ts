import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Block } from "@blazetrails/redis-client";
import type { CommandHost, Key } from "../commands.js";

/** @noRailsEquivalent PERMANENT */
export type StreamEntry = [string, Record<string, string> | null, ...unknown[]];

type RefPolicyOptions = {
  keepref?: boolean | null;
  delref?: boolean | null;
  acked?: boolean | null;
};

type ReadOptions = {
  count?: number | null;
  maxCount?: unknown;
  maxSize?: unknown;
  block?: number | null;
};

type StreamsHost = CommandHost & {
  xstreamRefPolicyToken(policy: unknown): string;
  _xread(
    args: unknown[],
    keys: unknown,
    ids: unknown,
    blockingTimeoutMsec: number | null,
  ): Promise<Record<string, StreamEntry[]>>;
};

export const Streams = {
  xinfo(
    this: CommandHost,
    subcommand: string,
    key: Key,
    group: string | null = null,
  ): Promise<unknown> {
    const args: unknown[] = ["xinfo", subcommand, key, group].filter((arg) => arg != null);
    let block: Block | null = null;
    switch (String(subcommand).toLowerCase()) {
      case "stream":
        block = TopLevel.Redis!.Commands.Hashify;
        break;
      case "groups":
      case "consumers":
        block = (r) => (r as unknown[]).map(TopLevel.Redis!.Commands.Hashify);
        break;
    }

    return this.sendCommand(args, block);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  xadd(
    this: StreamsHost,
    key: Key,
    entry: unknown[] | object,
    {
      approximate = null,
      maxlen = null,
      minid = null,
      limit = null,
      nomkstream = null,
      id = "*",
      policy = null,
      idmp = null,
      idmpauto = null,
      ...rest
    }: {
      approximate?: boolean | null;
      maxlen?: number | null;
      minid?: unknown;
      limit?: number | null;
      nomkstream?: boolean | null;
      id?: string;
      policy?: string | null;
      idmp?: unknown[] | null;
      idmpauto?: string | null;
    } = {},
  ): Promise<string | null> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["xadd", key];
    if (nomkstream) args.push("NOMKSTREAM");
    if (policy != null) args.push(this.xstreamRefPolicyToken(policy));
    if (idmp != null) {
      if (idmpauto != null) throw new ArgumentError("can't supply both idmp and idmpauto");

      const [pid, iid] = [idmp].flat(1);
      if (pid == null || iid == null) {
        throw new ArgumentError("idmp must be [producer_id, idempotent_id]");
      }

      args.push("IDMP", pid, iid);
    } else if (idmpauto != null) {
      args.push("IDMPAUTO", idmpauto);
    }
    if (maxlen != null) {
      if (minid != null) throw new ArgumentError("can't supply both maxlen and minid");

      args.push("MAXLEN");
      if (approximate) args.push("~");
      args.push(maxlen);
    } else if (minid != null) {
      args.push("MINID");
      if (approximate) args.push("~");
      args.push(minid);
    }
    if (limit != null) args.push("LIMIT", limit);
    args.push(id);
    args.push(
      ...(entry instanceof Map
        ? [...entry].flat()
        : rbObjIsKindOf(entry, Hash)
          ? Object.entries(entry).flat()
          : (entry as unknown[]).flat(Infinity)),
    );
    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  xtrim(
    this: StreamsHost,
    key: Key,
    lenOrId: unknown,
    {
      strategy = "MAXLEN",
      approximate = false,
      limit = null,
      policy = null,
      ...rest
    }: {
      strategy?: string;
      approximate?: boolean;
      limit?: number | null;
      policy?: string | null;
    } = {},
  ): Promise<number> {
    rbGetKwargs(rest, []);
    strategy = String(strategy).toUpperCase();

    const args: unknown[] = ["xtrim", key, strategy];
    if (approximate) args.push("~");
    args.push(lenOrId);
    if (limit != null) args.push("LIMIT", limit);
    if (policy != null) args.push(this.xstreamRefPolicyToken(policy));
    return this.sendCommand(args);
  },

  xdel(this: CommandHost, key: Key, ...ids: unknown[]): Promise<number> {
    const args: unknown[] = ["xdel", key, ...ids.flat(Infinity)];
    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  xdelex(this: CommandHost, key: Key, ...ids: unknown[]): Promise<number[]> {
    const {
      keepref = null,
      delref = null,
      acked = null,
      ...rest
    } = (rbObjIsKindOf(ids.at(-1), Hash) ? ids.pop() : {}) as RefPolicyOptions;
    rbGetKwargs(rest, []);
    if ([keepref, delref, acked].filter((option) => option).length > 1) {
      throw new ArgumentError("keepref, delref, and acked are mutually exclusive");
    }

    ids = ids.flat(Infinity);
    const args: unknown[] = ["xdelex", key];
    if (keepref) args.push("KEEPREF");
    if (delref) args.push("DELREF");
    if (acked) args.push("ACKED");
    args.push("IDS", ids.length, ...ids);

    return this.sendCommand(args);
  },

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm rbGetKwargs — PERMANENT
   */
  xrange(
    this: CommandHost,
    key: Key,
    start: unknown = "-",
    rangeEnd: unknown = "+",
    options: { count?: number | null } = {},
  ): Promise<StreamEntry[]> {
    if (rbObjIsKindOf(start, Hash)) {
      options = start as { count?: number | null };
      start = "-";
    } else if (rbObjIsKindOf(rangeEnd, Hash)) {
      options = rangeEnd as { count?: number | null };
      rangeEnd = "+";
    }
    const { count = null, ...rest } = options;
    rbGetKwargs(rest, []);
    const args: unknown[] = ["xrange", key, start, rangeEnd];
    if (count != null) args.push("COUNT", count);
    return this.sendCommand(args, TopLevel.Redis!.Commands.HashifyStreamEntries);
  },

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm rbGetKwargs — PERMANENT
   */
  xrevrange(
    this: CommandHost,
    key: Key,
    rangeEnd: unknown = "+",
    start: unknown = "-",
    options: { count?: number | null } = {},
  ): Promise<StreamEntry[]> {
    if (rbObjIsKindOf(rangeEnd, Hash)) {
      options = rangeEnd as { count?: number | null };
      rangeEnd = "+";
    } else if (rbObjIsKindOf(start, Hash)) {
      options = start as { count?: number | null };
      start = "-";
    }
    const { count = null, ...rest } = options;
    rbGetKwargs(rest, []);
    const args: unknown[] = ["xrevrange", key, rangeEnd, start];
    if (count != null) args.push("COUNT", count);
    return this.sendCommand(args, TopLevel.Redis!.Commands.HashifyStreamEntries);
  },

  xlen(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["xlen", key]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  xread(
    this: StreamsHost,
    keys: unknown,
    ids: unknown,
    { count = null, maxCount = null, maxSize = null, block = null, ...rest }: ReadOptions = {},
  ): Promise<Record<string, StreamEntry[]>> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["xread"];
    if (count != null) args.push("COUNT", count);
    if (maxCount != null) args.push("MAXCOUNT", kernelInteger(maxCount));
    if (maxSize != null) args.push("MAXSIZE", kernelInteger(maxSize));
    if (block != null) args.push("BLOCK", Math.trunc(block));
    return this._xread(args, keys, ids, block);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  xgroup(
    this: CommandHost,
    subcommand: string,
    key: Key,
    group: string,
    idOrConsumer: unknown = null,
    {
      mkstream = false,
      entriesread = null,
      ...rest
    }: { mkstream?: boolean; entriesread?: unknown } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["xgroup", subcommand, key, group, idOrConsumer].filter(
      (arg) => arg != null,
    );
    if (mkstream) args.push("MKSTREAM");
    if (entriesread != null) args.push("ENTRIESREAD", kernelInteger(entriesread));
    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  xsetid(
    this: CommandHost,
    key: Key,
    id: unknown,
    {
      entriesadded = null,
      maxdeletedid = null,
      ...rest
    }: { entriesadded?: unknown; maxdeletedid?: unknown } = {},
  ): Promise<string> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["xsetid", key, id];
    if (entriesadded != null) args.push("ENTRIESADDED", kernelInteger(entriesadded));
    if (maxdeletedid != null) args.push("MAXDELETEDID", maxdeletedid);
    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  xcfgset(
    this: CommandHost,
    key: Key,
    { duration = null, maxsize = null, ...rest }: { duration?: unknown; maxsize?: unknown } = {},
  ): Promise<string> {
    rbGetKwargs(rest, []);
    if (duration == null && maxsize == null) {
      throw new ArgumentError("supply duration and/or maxsize");
    }

    const args: unknown[] = ["xcfgset", key];
    if (duration != null) args.push("IDMP-DURATION", kernelInteger(duration));
    if (maxsize != null) args.push("IDMP-MAXSIZE", kernelInteger(maxsize));
    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  xreadgroup(
    this: StreamsHost,
    group: string,
    consumer: string,
    keys: unknown,
    ids: unknown,
    {
      count = null,
      maxCount = null,
      maxSize = null,
      block = null,
      claim = null,
      noack = null,
      ...rest
    }: ReadOptions & { claim?: unknown; noack?: boolean | null } = {},
  ): Promise<Record<string, StreamEntry[]>> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["xreadgroup", "GROUP", group, consumer];
    if (count != null) args.push("COUNT", count);
    if (maxCount != null) args.push("MAXCOUNT", kernelInteger(maxCount));
    if (maxSize != null) args.push("MAXSIZE", kernelInteger(maxSize));
    if (block != null) args.push("BLOCK", Math.trunc(block));
    if (claim != null) args.push("CLAIM", kernelInteger(claim));
    if (noack) args.push("NOACK");
    return this._xread(args, keys, ids, block);
  },

  xack(this: CommandHost, key: Key, group: string, ...ids: unknown[]): Promise<number> {
    const args: unknown[] = ["xack", key, group, ...ids.flat(Infinity)];
    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  xackdel(this: CommandHost, key: Key, group: string, ...ids: unknown[]): Promise<number[]> {
    const {
      keepref = null,
      delref = null,
      acked = null,
      ...rest
    } = (rbObjIsKindOf(ids.at(-1), Hash) ? ids.pop() : {}) as RefPolicyOptions;
    rbGetKwargs(rest, []);
    if ([keepref, delref, acked].filter((option) => option).length > 1) {
      throw new ArgumentError("keepref, delref, and acked are mutually exclusive");
    }

    ids = ids.flat(Infinity);
    const args: unknown[] = ["xackdel", key, group];
    if (keepref) args.push("KEEPREF");
    if (delref) args.push("DELREF");
    if (acked) args.push("ACKED");
    args.push("IDS", ids.length, ...ids);

    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  xnack(
    this: CommandHost,
    key: Key,
    group: string,
    mode: string,
    ...ids: unknown[]
  ): Promise<number> {
    const {
      retrycount = null,
      force = null,
      ...rest
    } = (rbObjIsKindOf(ids.at(-1), Hash) ? ids.pop() : {}) as {
      retrycount?: unknown;
      force?: boolean | null;
    };
    rbGetKwargs(rest, []);
    mode = String(mode).toUpperCase();
    if (!["SILENT", "FAIL", "FATAL"].includes(mode)) {
      throw new ArgumentError("mode must be SILENT, FAIL or FATAL");
    }

    ids = ids.flat(Infinity);
    const args: unknown[] = ["xnack", key, group, mode, "IDS", ids.length, ...ids];
    if (retrycount != null) args.push("RETRYCOUNT", kernelInteger(retrycount));
    if (force) args.push("FORCE");
    return this.sendCommand(args);
  },

  xclaim(
    this: CommandHost,
    key: Key,
    group: string,
    consumer: string,
    minIdleTime: number,
    ...ids: unknown[]
  ): Promise<unknown[]> {
    const opts = (rbObjIsKindOf(ids.at(-1), Hash) ? ids.pop() : {}) as {
      idle?: unknown;
      time?: unknown;
      retrycount?: number | null;
      force?: boolean | null;
      justid?: boolean | null;
    };
    const args: unknown[] = ["xclaim", key, group, consumer, minIdleTime, ...ids.flat(Infinity)];
    if (opts.idle != null) args.push("IDLE", toI(opts.idle));
    if (opts.time != null) args.push("TIME", toI(opts.time));
    if (opts.retrycount != null) args.push("RETRYCOUNT", opts.retrycount);
    if (opts.force) args.push("FORCE");
    if (opts.justid) args.push("JUSTID");
    const blk = opts.justid
      ? TopLevel.Redis!.Commands.Noop
      : TopLevel.Redis!.Commands.HashifyStreamEntries;
    return this.sendCommand(args, blk);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  xautoclaim(
    this: CommandHost,
    key: Key,
    group: string,
    consumer: string,
    minIdleTime: number,
    start: unknown,
    { count = null, justid = false, ...rest }: { count?: number | null; justid?: boolean } = {},
  ): Promise<{ next: string; entries: unknown[]; deleted: string[] }> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["xautoclaim", key, group, consumer, minIdleTime, start];
    if (count != null) {
      args.push("COUNT", String(count));
    }
    if (justid) args.push("JUSTID");
    const blk = justid
      ? TopLevel.Redis!.Commands.HashifyStreamAutoclaimJustId
      : TopLevel.Redis!.Commands.HashifyStreamAutoclaim;
    return this.sendCommand(args, blk);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  xpending(this: CommandHost, key: Key, group: string, ...args: unknown[]): Promise<unknown> {
    const { idle = null, ...rest } = (rbObjIsKindOf(args.at(-1), Hash) ? args.pop() : {}) as {
      idle?: unknown;
    };
    rbGetKwargs(rest, []);
    const commandArgs: unknown[] = ["xpending", key, group];
    if (idle != null) commandArgs.push("IDLE", kernelInteger(idle));
    switch (args.length) {
      case 0:
      case 3:
      case 4:
        commandArgs.push(...args);
        break;
      default:
        throw new ArgumentError(
          `wrong number of arguments (given ${args.length + 2}, expected 2, 5 or 6)`,
        );
    }

    const summaryNeeded = args.length === 0;
    const blk = summaryNeeded
      ? TopLevel.Redis!.Commands.HashifyStreamPendings
      : TopLevel.Redis!.Commands.HashifyStreamPendingDetails;
    return this.sendCommand(commandArgs, blk);
  },

  /** @internal */
  xstreamRefPolicyToken(policy: unknown): string {
    const token = String(policy).toUpperCase();
    if (!["KEEPREF", "DELREF", "ACKED"].includes(token)) {
      throw new ArgumentError("policy must be :keepref, :delref, or :acked");
    }

    return token;
  },

  /** @internal */
  _xread(
    this: CommandHost,
    args: unknown[],
    keys: unknown,
    ids: unknown,
    blockingTimeoutMsec: number | null,
  ): Promise<Record<string, StreamEntry[]>> {
    keys = Array.isArray(keys) ? keys : [keys];
    ids = Array.isArray(ids) ? ids : [ids];
    args.push("STREAMS");
    args.push(...(keys as unknown[]));
    args.push(...(ids as unknown[]));

    if (blockingTimeoutMsec == null) {
      return this.sendCommand(args, TopLevel.Redis!.Commands.HashifyStreams);
    } else if (Number(blockingTimeoutMsec) === 0) {
      return this.sendBlockingCommand(args, 0, TopLevel.Redis!.Commands.HashifyStreams);
    } else {
      return this.sendBlockingCommand(
        args,
        Number(blockingTimeoutMsec) / 1_000,
        TopLevel.Redis!.Commands.HashifyStreams,
      );
    }
  },
};
