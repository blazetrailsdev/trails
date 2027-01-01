import { block, Hash, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { eachSlice } from "@blazetrails/ruby-compat/enumerable";
import { toEnum, type Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import type { Block } from "@blazetrails/redis-client";
import type { CommandHost, Key } from "../commands.js";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Keys, type ScanOptions } from "./keys.js";

export type TtlOptions = {
  ex?: number | null;
  px?: number | null;
  exat?: number | null;
  pxat?: number | null;
};

export type ExpireCondition = {
  nx?: boolean | null;
  xx?: boolean | null;
  gt?: boolean | null;
  lt?: boolean | null;
};

type HashesHost = CommandHost & {
  hmset(key: Key, ...attrs: unknown[]): Promise<string>;
  hmget(key: Key, ...fields: unknown[]): Promise<unknown>;
  hscan(key: Key, cursor: unknown, options?: ScanOptions): Promise<[string, unknown[]]>;
};

export const Hashes = {
  hlen(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["hlen", key]);
  },

  hset(this: CommandHost, key: Key, ...attrs: unknown[]): Promise<number> {
    if (attrs.length === 1 && (attrs[0] instanceof Map || rbObjIsKindOf(attrs[0], Hash)))
      attrs =
        attrs[0] instanceof Map ? [...attrs[0]].flat() : Object.entries(attrs[0] as object).flat();
    if (attrs.length === 0) return Promise.resolve(0);

    return this.sendCommand(["hset", key, ...attrs]);
  },

  hsetnx(this: CommandHost, key: Key, field: unknown, value: unknown): Promise<boolean> {
    return this.sendCommand(["hsetnx", key, field, value], TopLevel.Redis!.Commands.Boolify);
  },

  hmset(this: CommandHost, key: Key, ...attrs: unknown[]): Promise<string> {
    return this.sendCommand(["hmset", key, ...attrs]);
  },

  mappedHmset(
    this: HashesHost,
    key: Key,
    hash: Record<string, unknown> | Map<unknown, unknown>,
  ): Promise<string> {
    return this.hmset(key, (hash instanceof Map ? [...hash] : Object.entries(hash)).flat());
  },

  hget(this: CommandHost, key: Key, field: unknown): Promise<string | null> {
    return this.sendCommand(["hget", key, field]);
  },

  hmget(this: CommandHost, key: Key, ...fields: unknown[]): Promise<unknown> {
    const blk = rbBlockGivenP(fields.at(-1)) ? (fields.pop() as Block) : undefined;
    fields = fields.flat(1);
    return this.sendCommand(["hmget", key, ...fields], blk);
  },

  mappedHmget(this: HashesHost, key: Key, ...fields: unknown[]): Promise<unknown> {
    fields = fields.flat(1);
    return this.hmget(
      key,
      fields,
      block((reply: unknown) => {
        if (Array.isArray(reply)) {
          return Object.fromEntries(fields.map((field, i) => [field, reply[i]]));
        } else {
          return reply;
        }
      }),
    );
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  hrandfield(
    this: CommandHost,
    key: Key,
    count: number | null = null,
    {
      withvalues = false,
      withValues = withvalues,
      ...rest
    }: { withvalues?: boolean; withValues?: boolean } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    if (withValues && count == null) {
      throw new ArgumentError("count argument must be specified");
    }

    const args: unknown[] = ["hrandfield", key];
    if (count != null) args.push(count);
    if (withValues) args.push("WITHVALUES");

    const parser = withValues ? TopLevel.Redis!.Commands.Pairify : undefined;
    return this.sendCommand(args, parser);
  },

  hdel(this: CommandHost, key: Key, ...fields: unknown[]): Promise<number> {
    fields = fields.flat(1);
    return this.sendCommand(["hdel", key, ...fields]);
  },

  hgetdel(this: CommandHost, key: Key, ...fields: unknown[]): Promise<unknown[]> {
    fields = fields.flat(1);
    return this.sendCommand(["hgetdel", key, "FIELDS", fields.length, ...fields]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  hgetex(this: CommandHost, key: Key, ...fieldsAndOptions: unknown[]): Promise<unknown[]> {
    const {
      ex = null,
      px = null,
      exat = null,
      pxat = null,
      persist = false,
      ...rest
    } = (
      rbObjIsKindOf(fieldsAndOptions.at(-1), Hash) ? fieldsAndOptions.pop() : {}
    ) as TtlOptions & {
      persist?: boolean;
    };
    rbGetKwargs(rest, []);
    if (
      [ex, px, exat, pxat, persist].filter((option) => option != null && option !== false).length >
      1
    ) {
      throw new ArgumentError("ex, px, exat, pxat, and persist are mutually exclusive");
    }

    const fields = fieldsAndOptions.flat(1);
    const args: unknown[] = ["hgetex", key];
    if (ex != null) args.push("EX", kernelInteger(ex));
    if (px != null) args.push("PX", kernelInteger(px));
    if (exat != null) args.push("EXAT", kernelInteger(exat));
    if (pxat != null) args.push("PXAT", kernelInteger(pxat));
    if (persist) args.push("PERSIST");
    args.push("FIELDS", fields.length, ...fields);

    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  hsetex(this: CommandHost, key: Key, ...attrs: unknown[]): Promise<number> {
    const { fnx, fxx, ex, px, exat, pxat, keepttl, ...rest } = (
      attrs.length > 1 && rbObjIsKindOf(attrs.at(-1), Hash) ? attrs.pop() : {}
    ) as TtlOptions & { fnx?: boolean | null; fxx?: boolean | null; keepttl?: boolean };
    rbGetKwargs(rest, []);
    if (fnx && fxx) throw new ArgumentError("fnx and fxx are mutually exclusive");

    if ([ex, px, exat, pxat, keepttl || null].filter((option) => option != null).length > 1) {
      throw new ArgumentError("ex, px, exat, pxat, and keepttl are mutually exclusive");
    }

    if (attrs.length === 1 && (attrs[0] instanceof Map || rbObjIsKindOf(attrs[0], Hash)))
      attrs =
        attrs[0] instanceof Map ? [...attrs[0]].flat() : Object.entries(attrs[0] as object).flat();
    attrs = attrs.flat(1);

    const args: unknown[] = ["hsetex", key];
    if (fnx) args.push("FNX");
    if (fxx) args.push("FXX");
    if (ex != null) args.push("EX", kernelInteger(ex));
    if (px != null) args.push("PX", kernelInteger(px));
    if (exat != null) args.push("EXAT", kernelInteger(exat));
    if (pxat != null) args.push("PXAT", kernelInteger(pxat));
    if (keepttl) args.push("KEEPTTL");
    args.push("FIELDS", Math.floor(attrs.length / 2), ...attrs);

    return this.sendCommand(args);
  },

  hexists(this: CommandHost, key: Key, field: unknown): Promise<boolean> {
    return this.sendCommand(["hexists", key, field], TopLevel.Redis!.Commands.Boolify);
  },

  hincrby(this: CommandHost, key: Key, field: unknown, increment: unknown): Promise<number> {
    return this.sendCommand(["hincrby", key, field, kernelInteger(increment)]);
  },

  hincrbyfloat(this: CommandHost, key: Key, field: unknown, increment: unknown): Promise<number> {
    return this.sendCommand(
      ["hincrbyfloat", key, field, kernelFloat(increment)],
      TopLevel.Redis!.Commands.Floatify,
    );
  },

  hkeys(this: CommandHost, key: Key): Promise<string[]> {
    return this.sendCommand(["hkeys", key]);
  },

  hvals(this: CommandHost, key: Key): Promise<string[]> {
    return this.sendCommand(["hvals", key]);
  },

  hgetall(this: CommandHost, key: Key): Promise<Record<string, string>> {
    return this.sendCommand(["hgetall", key], TopLevel.Redis!.Commands.Hashify);
  },

  hscan(
    this: CommandHost,
    key: Key,
    cursor: unknown,
    options: ScanOptions = {},
  ): Promise<[string, unknown[]]> {
    return Keys._scan.call(this, "hscan", cursor, [key], options, (reply) => {
      if (options.novalues) {
        return reply;
      } else {
        const [next, values] = reply as [string, unknown[]];
        return [next, [...eachSlice(values, 2)]];
      }
    });
  },

  hscanEach(
    this: HashesHost,
    key: Key,
    options: ScanOptions = {},
    block: ((value: unknown) => unknown) | null = null,
  ): Promise<void> | Enumerator {
    if (!block) return toEnum(this, "hscanEach", key, options);

    return (async () => {
      let cursor: unknown = 0;
      for (;;) {
        let values: unknown[];
        [cursor, values] = await this.hscan(key, cursor, options);
        for (const value of values) await block(value);
        if (cursor === "0") break;
      }
    })();
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  hexpire(this: CommandHost, key: Key, ttl: unknown, ...fields: unknown[]): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(fields.at(-1), Hash) ? fields.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    fields = fields.flat(1);
    const args: unknown[] = ["hexpire", key, kernelInteger(ttl)];
    args.push(...Hashes.hashFieldExpirationCondition(nx, xx, gt, lt));
    args.push("FIELDS", fields.length, ...fields);

    return this.sendCommand(args);
  },

  httl(this: CommandHost, key: Key, ...fields: unknown[]): Promise<number[]> {
    fields = fields.flat(1);
    return this.sendCommand(["httl", key, "FIELDS", fields.length, ...fields]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  hpexpire(this: CommandHost, key: Key, ttl: unknown, ...fields: unknown[]): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(fields.at(-1), Hash) ? fields.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    fields = fields.flat(1);
    const args: unknown[] = ["hpexpire", key, kernelInteger(ttl)];
    args.push(...Hashes.hashFieldExpirationCondition(nx, xx, gt, lt));
    args.push("FIELDS", fields.length, ...fields);

    return this.sendCommand(args);
  },

  hpttl(this: CommandHost, key: Key, ...fields: unknown[]): Promise<number[]> {
    fields = fields.flat(1);
    return this.sendCommand(["hpttl", key, "FIELDS", fields.length, ...fields]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  hexpireat(
    this: CommandHost,
    key: Key,
    unixTimeSeconds: unknown,
    ...fields: unknown[]
  ): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(fields.at(-1), Hash) ? fields.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    fields = fields.flat(1);
    const args: unknown[] = ["hexpireat", key, kernelInteger(unixTimeSeconds)];
    args.push(...Hashes.hashFieldExpirationCondition(nx, xx, gt, lt));
    args.push("FIELDS", fields.length, ...fields);

    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  hpexpireat(
    this: CommandHost,
    key: Key,
    unixTimeMilliseconds: unknown,
    ...fields: unknown[]
  ): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(fields.at(-1), Hash) ? fields.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    fields = fields.flat(1);
    const args: unknown[] = ["hpexpireat", key, kernelInteger(unixTimeMilliseconds)];
    args.push(...Hashes.hashFieldExpirationCondition(nx, xx, gt, lt));
    args.push("FIELDS", fields.length, ...fields);

    return this.sendCommand(args);
  },

  hexpiretime(this: CommandHost, key: Key, ...fields: unknown[]): Promise<number[]> {
    fields = fields.flat(1);
    return this.sendCommand(["hexpiretime", key, "FIELDS", fields.length, ...fields]);
  },

  hpexpiretime(this: CommandHost, key: Key, ...fields: unknown[]): Promise<number[]> {
    fields = fields.flat(1);
    return this.sendCommand(["hpexpiretime", key, "FIELDS", fields.length, ...fields]);
  },

  hpersist(this: CommandHost, key: Key, ...fields: unknown[]): Promise<number[]> {
    fields = fields.flat(1);
    return this.sendCommand(["hpersist", key, "FIELDS", fields.length, ...fields]);
  },

  himportPrepare(this: CommandHost, fieldsetName: string, ...fields: unknown[]): Promise<string> {
    fields = fields.flat(1);
    if (fields.length === 0) throw new ArgumentError("fields must not be empty");

    return this.sendCommand(["himport", "PREPARE", fieldsetName, ...fields]);
  },

  himportSet(
    this: CommandHost,
    key: Key,
    fieldsetName: string,
    ...values: unknown[]
  ): Promise<string> {
    values = values.flat(1);
    if (values.length === 0) throw new ArgumentError("values must not be empty");

    return this.sendCommand(["himport", "SET", key, fieldsetName, ...values]);
  },

  himportDiscard(this: CommandHost, fieldsetName: string): Promise<number> {
    return this.sendCommand(["himport", "DISCARD", fieldsetName]);
  },

  himportDiscardAll(this: CommandHost): Promise<number> {
    return this.sendCommand(["himport", "DISCARDALL"]);
  },

  /** @internal */
  hashFieldExpirationCondition(
    nx: boolean | null | undefined,
    xx: boolean | null | undefined,
    gt: boolean | null | undefined,
    lt: boolean | null | undefined,
  ): string[] {
    const condition: string[] = [];
    if (nx) condition.push("NX");
    if (xx) condition.push("XX");
    if (gt) condition.push("GT");
    if (lt) condition.push("LT");
    if (condition.length > 1) {
      throw new ArgumentError("only one of :nx, :xx, :gt, :lt can be specified");
    }

    return condition;
  },
};
