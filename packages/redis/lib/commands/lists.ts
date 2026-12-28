import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbModName, rbObjClass, toS } from "@blazetrails/ruby-compat/object";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import type { Block } from "@blazetrails/redis-client";
import type { CommandHost, Key } from "../commands.js";

type PopOptions = { modifier?: string; count?: number | null };
type Where = "LEFT" | "RIGHT" | "left" | "right";

export const Lists = {
  llen(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["llen", key]);
  },

  lmove(
    this: CommandHost,
    source: Key,
    destination: Key,
    whereSource: Where,
    whereDestination: Where,
  ): Promise<string | null> {
    [whereSource, whereDestination] = Lists._normalizeMoveWheres(whereSource, whereDestination);

    return this.sendCommand(["lmove", source, destination, whereSource, whereDestination]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  lmovem(
    this: CommandHost,
    source: Key,
    destination: Key,
    whereSource: Where,
    whereDestination: Where,
    {
      count = null,
      exactly = null,
      order = null,
      ...rest
    }: { count?: number | null; exactly?: number | null; order?: string | null } = {},
  ): Promise<string[] | null> {
    rbGetKwargs(rest, []);
    [whereSource, whereDestination] = Lists._normalizeMoveWheres(whereSource, whereDestination);

    const args: unknown[] = ["lmovem", source, destination, whereSource, whereDestination];
    args.push(...Lists._movemAmountArgs(count, exactly, order));

    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  blmovem(
    this: CommandHost,
    source: Key,
    destination: Key,
    whereSource: Where,
    whereDestination: Where,
    {
      timeout = 0,
      count = null,
      exactly = null,
      order = null,
      ...rest
    }: {
      timeout?: number;
      count?: number | null;
      exactly?: number | null;
      order?: string | null;
    } = {},
  ): Promise<string[] | null> {
    rbGetKwargs(rest, []);
    [whereSource, whereDestination] = Lists._normalizeMoveWheres(whereSource, whereDestination);

    const command: unknown[] = [
      "blmovem",
      source,
      destination,
      whereSource,
      whereDestination,
      timeout,
    ];
    command.push(...Lists._movemAmountArgs(count, exactly, order));

    return this.sendBlockingCommand(command, timeout);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  blmove(
    this: CommandHost,
    source: Key,
    destination: Key,
    whereSource: Where,
    whereDestination: Where,
    { timeout = 0, ...rest }: { timeout?: number } = {},
  ): Promise<string | null> {
    rbGetKwargs(rest, []);
    [whereSource, whereDestination] = Lists._normalizeMoveWheres(whereSource, whereDestination);

    const command = ["blmove", source, destination, whereSource, whereDestination, timeout];
    return this.sendBlockingCommand(command, timeout);
  },

  lpush(this: CommandHost, key: Key, value: unknown): Promise<number> {
    return this.sendCommand(["lpush", key, value]);
  },

  lpushx(this: CommandHost, key: Key, value: unknown): Promise<number> {
    return this.sendCommand(["lpushx", key, value]);
  },

  rpush(this: CommandHost, key: Key, value: unknown): Promise<number> {
    return this.sendCommand(["rpush", key, value]);
  },

  rpushx(this: CommandHost, key: Key, value: unknown): Promise<number> {
    return this.sendCommand(["rpushx", key, value]);
  },

  lpop(this: CommandHost, key: Key, count: unknown = null): Promise<unknown> {
    const command: unknown[] = ["lpop", key];
    if (count != null) command.push(kernelInteger(count));
    return this.sendCommand(command);
  },

  rpop(this: CommandHost, key: Key, count: unknown = null): Promise<unknown> {
    const command: unknown[] = ["rpop", key];
    if (count != null) command.push(kernelInteger(count));
    return this.sendCommand(command);
  },

  rpoplpush(this: CommandHost, source: Key, destination: Key): Promise<string | null> {
    return this.sendCommand(["rpoplpush", source, destination]);
  },

  blpop(this: CommandHost, ...args: unknown[]): Promise<[string, string] | null> {
    return Lists._bpop.call(this, "blpop", args) as Promise<[string, string] | null>;
  },

  brpop(this: CommandHost, ...args: unknown[]): Promise<[string, string] | null> {
    return Lists._bpop.call(this, "brpop", args) as Promise<[string, string] | null>;
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  brpoplpush(
    this: CommandHost,
    source: Key,
    destination: Key,
    { timeout = 0, ...rest }: { timeout?: number } = {},
  ): Promise<string | null> {
    rbGetKwargs(rest, []);
    const command = ["brpoplpush", source, destination, timeout];
    return this.sendBlockingCommand(command, timeout);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  blmpop(this: CommandHost, timeout: number, ...keysAndOptions: unknown[]): Promise<unknown> {
    const {
      modifier = "LEFT",
      count = null,
      ...rest
    } = (rbObjIsKindOf(keysAndOptions.at(-1), Hash) ? keysAndOptions.pop() : {}) as PopOptions;
    rbGetKwargs(rest, []);
    const keys = keysAndOptions;
    if (!(modifier === "LEFT" || modifier === "RIGHT")) {
      throw new ArgumentError("Pick either LEFT or RIGHT");
    }

    const args: unknown[] = ["blmpop", timeout, keys.length, ...keys, modifier];
    if (count != null) args.push("COUNT", kernelInteger(count));

    return this.sendBlockingCommand(args, timeout);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  lmpop(this: CommandHost, ...keysAndOptions: unknown[]): Promise<unknown> {
    const {
      modifier = "LEFT",
      count = null,
      ...rest
    } = (rbObjIsKindOf(keysAndOptions.at(-1), Hash) ? keysAndOptions.pop() : {}) as PopOptions;
    rbGetKwargs(rest, []);
    const keys = keysAndOptions;
    if (!(modifier === "LEFT" || modifier === "RIGHT")) {
      throw new ArgumentError("Pick either LEFT or RIGHT");
    }

    const args: unknown[] = ["lmpop", keys.length, ...keys, modifier];
    if (count != null) args.push("COUNT", kernelInteger(count));

    return this.sendCommand(args);
  },

  lindex(this: CommandHost, key: Key, index: unknown): Promise<string | null> {
    return this.sendCommand(["lindex", key, kernelInteger(index)]);
  },

  linsert(
    this: CommandHost,
    key: Key,
    where: string,
    pivot: unknown,
    value: unknown,
  ): Promise<number> {
    return this.sendCommand(["linsert", key, where, pivot, value]);
  },

  lrange(this: CommandHost, key: Key, start: unknown, stop: unknown): Promise<string[]> {
    return this.sendCommand(["lrange", key, kernelInteger(start), kernelInteger(stop)]);
  },

  lrem(this: CommandHost, key: Key, count: unknown, value: unknown): Promise<number> {
    return this.sendCommand(["lrem", key, kernelInteger(count), value]);
  },

  lset(this: CommandHost, key: Key, index: unknown, value: unknown): Promise<string> {
    return this.sendCommand(["lset", key, kernelInteger(index), value]);
  },

  ltrim(this: CommandHost, key: Key, start: unknown, stop: unknown): Promise<string> {
    return this.sendCommand(["ltrim", key, kernelInteger(start), kernelInteger(stop)]);
  },

  /** @internal */
  _bpop(this: CommandHost, cmd: string, args: unknown[], blk?: Block | null): Promise<unknown> {
    let timeout: unknown = null;
    const last = args.at(-1);
    if (rbObjIsKindOf(last, Hash)) {
      const options = args.pop() as { timeout?: unknown };
      timeout = options.timeout;
    }

    timeout ??= 0;
    if (typeof timeout !== "number") {
      throw new ArgumentError(
        `timeout must be an Integer or Float, got: ${rbModName(rbObjClass(timeout)) as string}`,
      );
    }

    args = args.flat(1);
    const command = [cmd, ...args];
    command.push(timeout);
    return this.sendBlockingCommand(command, timeout, blk);
  },

  /** @internal */
  _movemAmountArgs(count: unknown, exactly: unknown, order: unknown): unknown[] {
    if (count != null && exactly != null) {
      throw new ArgumentError("Pick either count or exactly, not both");
    }

    if (count != null || exactly != null) {
      order = (isSymbol(order) ? symbolToS(order) : toS(order)).toUpperCase();
      if (order !== "OBO" && order !== "BULK") {
        throw new ArgumentError("order must be 'OBO' or 'BULK'");
      }

      return [count != null ? "COUNT" : "EXACTLY", kernelInteger(count ?? exactly), order];
    } else if (order != null) {
      throw new ArgumentError("order requires count or exactly");
    } else {
      return [];
    }
  },

  /** @internal */
  _normalizeMoveWheres(whereSource: unknown, whereDestination: unknown): [Where, Where] {
    whereSource = (isSymbol(whereSource) ? symbolToS(whereSource) : toS(whereSource)).toUpperCase();
    whereDestination = (
      isSymbol(whereDestination) ? symbolToS(whereDestination) : toS(whereDestination)
    ).toUpperCase();

    if (whereSource !== "LEFT" && whereSource !== "RIGHT") {
      throw new ArgumentError("where_source must be 'LEFT' or 'RIGHT'");
    }

    if (whereDestination !== "LEFT" && whereDestination !== "RIGHT") {
      throw new ArgumentError("where_destination must be 'LEFT' or 'RIGHT'");
    }

    return [whereSource, whereDestination];
  },
};
