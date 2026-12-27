import { rbFArray } from "@blazetrails/ruby-compat/array";
import { toEnum, type Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import type { CommandHost, Key } from "../commands.js";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Keys, type ScanOptions } from "./keys.js";
import { Lists } from "./lists.js";

type RangeOptions = {
  byscore?: boolean;
  byScore?: boolean;
  bylex?: boolean;
  byLex?: boolean;
  rev?: boolean;
  limit?: [unknown, unknown] | null;
  withscores?: boolean;
  withScores?: boolean;
};

type ZsetsOperationOptions = {
  weights?: unknown[] | null;
  aggregate?: string | null;
  withScores?: boolean;
};

type PopOptions = { modifier?: string | null; count?: number | null };

type SortedSetsHost = CommandHost & {
  zscan(key: Key, cursor: unknown, options?: ScanOptions): Promise<[string, unknown[]]>;
};

export const SortedSets = {
  zcard(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["zcard", key]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zadd(this: CommandHost, key: Key, ...argsAndOptions: unknown[]): Promise<unknown> {
    const last = argsAndOptions.at(-1);
    const {
      nx = null,
      xx = null,
      lt = null,
      gt = null,
      ch = null,
      incr = null,
      ...rest
    } = (
      argsAndOptions.length > 1 && rbObjIsKindOf(last, Hash) ? argsAndOptions.pop() : {}
    ) as Record<string, boolean | null | undefined>;
    rbGetKwargs(rest, []);
    const args = argsAndOptions;
    const command: unknown[] = ["zadd", key];
    if (nx) command.push("NX");
    if (xx) command.push("XX");
    if (lt) command.push("LT");
    if (gt) command.push("GT");
    if (ch) command.push("CH");
    if (incr) command.push("INCR");

    if (args.length === 1 && Array.isArray(args[0])) {
      const membersToAdd = args[0] as unknown[];
      if (membersToAdd.length === 0) return Promise.resolve(0);

      return this.sendCommand(
        [...command, ...membersToAdd],
        incr ? TopLevel.Redis!.Commands.Floatify : null,
      );
    } else if (args.length === 2) {
      return this.sendCommand(
        [...command, ...args],
        incr ? TopLevel.Redis!.Commands.Floatify : TopLevel.Redis!.Commands.Boolify,
      );
    } else {
      throw new ArgumentError("wrong number of arguments");
    }
  },

  zincrby(this: CommandHost, key: Key, increment: unknown, member: unknown): Promise<number> {
    return this.sendCommand(["zincrby", key, increment, member], TopLevel.Redis!.Commands.Floatify);
  },

  zrem(this: CommandHost, key: Key, member: unknown): Promise<unknown> {
    if (Array.isArray(member)) {
      const membersToRemove = member;
      if (membersToRemove.length === 0) return Promise.resolve(0);
    }

    return this.sendCommand(["zrem", key, member], (reply) => {
      if (Array.isArray(member)) {
        return reply;
      } else {
        return TopLevel.Redis!.Commands.Boolify(reply);
      }
    });
  },

  zpopmax(this: CommandHost, key: Key, count: unknown = null): Promise<unknown> {
    const command: unknown[] = ["zpopmax", key];
    if (count != null) command.push(kernelInteger(count));
    return this.sendCommand(command, (members) => {
      members = TopLevel.Redis!.Commands.FloatifyPairs(members);
      return Math.trunc(Number(count ?? 0)) > 1 ? members : ((members as unknown[])[0] ?? null);
    });
  },

  zpopmin(this: CommandHost, key: Key, count: unknown = null): Promise<unknown> {
    const command: unknown[] = ["zpopmin", key];
    if (count != null) command.push(kernelInteger(count));
    return this.sendCommand(command, (members) => {
      members = TopLevel.Redis!.Commands.FloatifyPairs(members);
      return Math.trunc(Number(count ?? 0)) > 1 ? members : ((members as unknown[])[0] ?? null);
    });
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  bzmpop(this: CommandHost, timeout: number, ...keys: unknown[]): Promise<unknown> {
    const {
      modifier = "MIN",
      count = null,
      ...rest
    } = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as PopOptions;
    rbGetKwargs(rest, []);
    if (!(modifier === "MIN" || modifier === "MAX")) {
      throw new ArgumentError("Pick either MIN or MAX");
    }

    const args: unknown[] = ["bzmpop", timeout, keys.length, ...keys, modifier];
    if (count != null) args.push("COUNT", kernelInteger(count));

    return this.sendBlockingCommand(
      args,
      timeout,
      (response) =>
        (response as unknown[] | null)?.map((entry) => {
          if (typeof entry === "string") return entry;
          if (Array.isArray(entry)) {
            return entry.map((pair) => TopLevel.Redis!.Commands.FloatifyPairs(pair)).flat(1);
          }
          return null;
        }) ?? null,
    );
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zmpop(this: CommandHost, ...keys: unknown[]): Promise<unknown> {
    const {
      modifier = "MIN",
      count = null,
      ...rest
    } = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as PopOptions;
    rbGetKwargs(rest, []);
    if (!(modifier === "MIN" || modifier === "MAX")) {
      throw new ArgumentError("Pick either MIN or MAX");
    }

    const args: unknown[] = ["zmpop", keys.length, ...keys, modifier];
    if (count != null) args.push("COUNT", kernelInteger(count));

    return this.sendCommand(
      args,
      (response) =>
        (response as unknown[] | null)?.map((entry) => {
          if (typeof entry === "string") return entry;
          if (Array.isArray(entry)) {
            return entry.map((pair) => TopLevel.Redis!.Commands.FloatifyPairs(pair)).flat(1);
          }
          return null;
        }) ?? null,
    );
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zmove(
    this: CommandHost,
    source: Key,
    destination: Key,
    {
      modifier = null,
      byscore = null,
      count = null,
      ...rest
    }: {
      modifier?: string | null;
      byscore?: [unknown, unknown] | null;
      count?: number | null;
    } = {},
  ): Promise<[string, number][]> {
    rbGetKwargs(rest, []);
    if (modifier != null && byscore) {
      throw new ArgumentError("Pick either modifier or byscore");
    }

    const args: unknown[] = ["zmove", source, destination];
    if (byscore) {
      const [min, max] = byscore;
      args.push("BYSCORE", min, max);
    } else {
      modifier ??= "MIN";
      if (!(modifier === "MIN" || modifier === "MAX")) {
        throw new ArgumentError("Pick either MIN or MAX");
      }

      args.push(modifier);
    }
    if (count != null) args.push("COUNT", kernelInteger(count));

    return this.sendCommand(args, TopLevel.Redis!.Commands.FloatifyPairs);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  bzmove(
    this: CommandHost,
    source: Key,
    destination: Key,
    {
      timeout = 0,
      modifier = "MIN",
      count = null,
      ...rest
    }: { timeout?: number; modifier?: string; count?: number | null } = {},
  ): Promise<[string, number][] | null> {
    rbGetKwargs(rest, []);
    if (!(modifier === "MIN" || modifier === "MAX")) {
      throw new ArgumentError("Pick either MIN or MAX");
    }

    const args: unknown[] = ["bzmove", source, destination, modifier, timeout];
    if (count != null) args.push("COUNT", kernelInteger(count));

    return this.sendBlockingCommand(args, timeout, TopLevel.Redis!.Commands.FloatifyPairs);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zmovemember(
    this: CommandHost,
    source: Key,
    destination: Key,
    members: unknown,
    { nx = null, xx = null, ...rest }: { nx?: boolean | null; xx?: boolean | null } = {},
  ): Promise<[string, number][]> {
    rbGetKwargs(rest, []);
    if (nx && xx) throw new ArgumentError("Pick either NX or XX");

    members = rbFArray(members);
    const args: unknown[] = ["zmovemember", source, destination];
    if (nx) args.push("NX");
    if (xx) args.push("XX");
    args.push("MEMBERS", (members as unknown[]).length);
    args.push(...(members as unknown[]));

    return this.sendCommand(args, TopLevel.Redis!.Commands.FloatifyPairs);
  },

  bzpopmax(this: CommandHost, ...args: unknown[]): Promise<unknown> {
    return Lists._bpop.call(this, "bzpopmax", args, (reply) =>
      Array.isArray(reply)
        ? [reply[0], reply[1], TopLevel.Redis!.Commands.Floatify(reply[2])]
        : reply,
    );
  },

  bzpopmin(this: CommandHost, ...args: unknown[]): Promise<unknown> {
    return Lists._bpop.call(this, "bzpopmin", args, (reply) =>
      Array.isArray(reply)
        ? [reply[0], reply[1], TopLevel.Redis!.Commands.Floatify(reply[2])]
        : reply,
    );
  },

  zscore(this: CommandHost, key: Key, member: unknown): Promise<number | null> {
    return this.sendCommand(["zscore", key, member], TopLevel.Redis!.Commands.Floatify);
  },

  zmscore(this: CommandHost, key: Key, ...members: unknown[]): Promise<(number | null)[]> {
    return this.sendCommand(["zmscore", key, ...members], (reply) =>
      (reply as unknown[]).map(TopLevel.Redis!.Commands.Floatify),
    );
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zrandmember(
    this: CommandHost,
    key: Key,
    count: unknown = null,
    {
      withscores = false,
      withScores = withscores,
      ...rest
    }: { withscores?: boolean; withScores?: boolean } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    if (withScores && count == null) {
      throw new ArgumentError("count argument must be specified");
    }

    const args: unknown[] = ["zrandmember", key];
    if (count != null) args.push(kernelInteger(count));

    let block;
    if (withScores) {
      args.push("WITHSCORES");
      block = TopLevel.Redis!.Commands.FloatifyPairs;
    }

    return this.sendCommand(args, block);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zrange(
    this: CommandHost,
    key: Key,
    start: unknown,
    stop: unknown,
    {
      byscore = false,
      byScore = byscore,
      bylex = false,
      byLex = bylex,
      rev = false,
      limit = null,
      withscores = false,
      withScores = withscores,
      ...rest
    }: RangeOptions = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    if (byScore && byLex) {
      throw new ArgumentError("only one of :by_score or :by_lex can be specified");
    }

    const args: unknown[] = ["zrange", key, start, stop];

    if (byScore) {
      args.push("BYSCORE");
    } else if (byLex) {
      args.push("BYLEX");
    }

    if (rev) args.push("REV");

    if (limit != null) {
      args.push("LIMIT");
      args.push(...limit.map((l) => kernelInteger(l)));
    }

    let block;
    if (withScores) {
      args.push("WITHSCORES");
      block = TopLevel.Redis!.Commands.FloatifyPairs;
    }

    return this.sendCommand(args, block);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zrangestore(
    this: CommandHost,
    destKey: Key,
    srcKey: Key,
    start: unknown,
    stop: unknown,
    {
      byscore = false,
      byScore = byscore,
      bylex = false,
      byLex = bylex,
      rev = false,
      limit = null,
      ...rest
    }: Omit<RangeOptions, "withscores" | "withScores"> = {},
  ): Promise<number> {
    rbGetKwargs(rest, []);
    if (byScore && byLex) {
      throw new ArgumentError("only one of :by_score or :by_lex can be specified");
    }

    const args: unknown[] = ["zrangestore", destKey, srcKey, start, stop];

    if (byScore) {
      args.push("BYSCORE");
    } else if (byLex) {
      args.push("BYLEX");
    }

    if (rev) args.push("REV");

    if (limit != null) {
      args.push("LIMIT");
      args.push(...limit.map((l) => kernelInteger(l)));
    }

    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zrevrange(
    this: CommandHost,
    key: Key,
    start: unknown,
    stop: unknown,
    {
      withscores = false,
      withScores = withscores,
      ...rest
    }: { withscores?: boolean; withScores?: boolean } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["zrevrange", key, kernelInteger(start), kernelInteger(stop)];

    let block;
    if (withScores) {
      args.push("WITHSCORES");
      block = TopLevel.Redis!.Commands.FloatifyPairs;
    }

    return this.sendCommand(args, block);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zrank(
    this: CommandHost,
    key: Key,
    member: unknown,
    {
      withscore = false,
      withScore = withscore,
      ...rest
    }: { withscore?: boolean; withScore?: boolean } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["zrank", key, member];

    let block;
    if (withScore) {
      args.push("WITHSCORE");
      block = TopLevel.Redis!.Commands.FloatifyPair;
    }

    return this.sendCommand(args, block);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zrevrank(
    this: CommandHost,
    key: Key,
    member: unknown,
    {
      withscore = false,
      withScore = withscore,
      ...rest
    }: { withscore?: boolean; withScore?: boolean } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["zrevrank", key, member];

    let block;
    if (withScore) {
      args.push("WITHSCORE");
      block = TopLevel.Redis!.Commands.FloatifyPair;
    }

    return this.sendCommand(args, block);
  },

  zremrangebyrank(this: CommandHost, key: Key, start: unknown, stop: unknown): Promise<number> {
    return this.sendCommand(["zremrangebyrank", key, start, stop]);
  },

  zlexcount(this: CommandHost, key: Key, min: unknown, max: unknown): Promise<number> {
    return this.sendCommand(["zlexcount", key, min, max]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zrangebylex(
    this: CommandHost,
    key: Key,
    min: unknown,
    max: unknown,
    { limit = null, ...rest }: { limit?: [unknown, unknown] | null } = {},
  ): Promise<string[]> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["zrangebylex", key, min, max];

    if (limit != null) {
      args.push("LIMIT");
      args.push(...limit.map((l) => kernelInteger(l)));
    }

    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zrevrangebylex(
    this: CommandHost,
    key: Key,
    max: unknown,
    min: unknown,
    { limit = null, ...rest }: { limit?: [unknown, unknown] | null } = {},
  ): Promise<string[]> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["zrevrangebylex", key, max, min];

    if (limit != null) {
      args.push("LIMIT");
      args.push(...limit.map((l) => kernelInteger(l)));
    }

    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zrangebyscore(
    this: CommandHost,
    key: Key,
    min: unknown,
    max: unknown,
    {
      withscores = false,
      withScores = withscores,
      limit = null,
      ...rest
    }: { withscores?: boolean; withScores?: boolean; limit?: [unknown, unknown] | null } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["zrangebyscore", key, min, max];

    let block;
    if (withScores) {
      args.push("WITHSCORES");
      block = TopLevel.Redis!.Commands.FloatifyPairs;
    }

    if (limit != null) {
      args.push("LIMIT");
      args.push(...limit.map((l) => kernelInteger(l)));
    }

    return this.sendCommand(args, block);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zrevrangebyscore(
    this: CommandHost,
    key: Key,
    max: unknown,
    min: unknown,
    {
      withscores = false,
      withScores = withscores,
      limit = null,
      ...rest
    }: { withscores?: boolean; withScores?: boolean; limit?: [unknown, unknown] | null } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["zrevrangebyscore", key, max, min];

    let block;
    if (withScores) {
      args.push("WITHSCORES");
      block = TopLevel.Redis!.Commands.FloatifyPairs;
    }

    if (limit != null) {
      args.push("LIMIT");
      args.push(...limit.map((l) => kernelInteger(l)));
    }

    return this.sendCommand(args, block);
  },

  zremrangebyscore(this: CommandHost, key: Key, min: unknown, max: unknown): Promise<number> {
    return this.sendCommand(["zremrangebyscore", key, min, max]);
  },

  zcount(this: CommandHost, key: Key, min: unknown, max: unknown): Promise<number> {
    return this.sendCommand(["zcount", key, min, max]);
  },

  zinter(this: CommandHost, ...args: unknown[]): Promise<unknown> {
    return SortedSets._zsetsOperation.call(this, "zinter", ...args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zintercard(this: CommandHost, ...keys: unknown[]): Promise<number> {
    const { limit, ...rest } = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as {
      limit?: number | null;
    };
    rbGetKwargs(rest, []);
    keys = keys.flat(1);
    const args: unknown[] = ["zintercard", keys.length, ...keys];
    if (limit != null) args.push("LIMIT", kernelInteger(limit));
    return this.sendCommand(args);
  },

  zinterstore(
    this: CommandHost,
    destination: Key,
    keys: unknown[],
    options: Omit<ZsetsOperationOptions, "withScores"> = {},
  ): Promise<number> {
    return SortedSets._zsetsOperationStore.call(this, "zinterstore", destination, keys, options);
  },

  zunion(this: CommandHost, ...args: unknown[]): Promise<unknown> {
    return SortedSets._zsetsOperation.call(this, "zunion", ...args);
  },

  zunionstore(
    this: CommandHost,
    destination: Key,
    keys: unknown[],
    options: Omit<ZsetsOperationOptions, "withScores"> = {},
  ): Promise<number> {
    return SortedSets._zsetsOperationStore.call(this, "zunionstore", destination, keys, options);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  zdiff(this: CommandHost, ...keys: unknown[]): Promise<unknown> {
    const { withScores = false, ...rest } = (
      rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}
    ) as {
      withScores?: boolean;
    };
    rbGetKwargs(rest, []);
    return SortedSets._zsetsOperation.call(this, "zdiff", ...keys, { withScores });
  },

  zdiffstore(
    this: CommandHost,
    destination: Key,
    keys: unknown[],
    options: Omit<ZsetsOperationOptions, "withScores"> = {},
  ): Promise<number> {
    return SortedSets._zsetsOperationStore.call(this, "zdiffstore", destination, keys, options);
  },

  zscan(
    this: CommandHost,
    key: Key,
    cursor: unknown,
    options: ScanOptions = {},
  ): Promise<[string, unknown[]]> {
    return Keys._scan.call(this, "zscan", cursor, [key], options, (reply) => {
      const [next, values] = reply as [string, unknown[]];
      return [next, TopLevel.Redis!.Commands.FloatifyPairs(values)];
    });
  },

  zscanEach(
    this: SortedSetsHost,
    key: Key,
    options: ScanOptions = {},
    block: ((pair: unknown) => unknown) | null = null,
  ): Promise<void> | Enumerator {
    if (!block) return toEnum(this, "zscanEach", key, options);

    return (async () => {
      let cursor: unknown = 0;
      for (;;) {
        let values: unknown[];
        [cursor, values] = await this.zscan(key, cursor, options);
        for (const value of values) await block(value);
        if (cursor === "0") break;
      }
    })();
  },
  /**
   * @internal
   * @inventedArm rbGetKwargs — PERMANENT
   */
  _zsetsOperation(this: CommandHost, cmd: string, ...keys: unknown[]): Promise<unknown> {
    const {
      weights = null,
      aggregate = null,
      withScores = false,
      ...rest
    } = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as ZsetsOperationOptions;
    rbGetKwargs(rest, []);
    keys = keys.flat(1);
    const command: unknown[] = [cmd, keys.length, ...keys];

    if (weights != null) {
      command.push("WEIGHTS");
      command.push(...weights);
    }

    if (aggregate != null) command.push("AGGREGATE", aggregate);

    let block;
    if (withScores) {
      command.push("WITHSCORES");
      block = TopLevel.Redis!.Commands.FloatifyPairs;
    }

    return this.sendCommand(command, block);
  },

  /**
   * @internal
   * @inventedArm rbGetKwargs — PERMANENT
   */
  _zsetsOperationStore(
    this: CommandHost,
    cmd: string,
    destination: Key,
    keys: unknown[],
    { weights = null, aggregate = null, ...rest }: Omit<ZsetsOperationOptions, "withScores">,
  ): Promise<number> {
    rbGetKwargs(rest, []);
    keys = keys.flat(1);
    const command: unknown[] = [cmd, destination, keys.length, ...keys];

    if (weights != null) {
      command.push("WEIGHTS");
      command.push(...weights);
    }

    if (aggregate != null) command.push("AGGREGATE", aggregate);

    return this.sendCommand(command);
  },
};
