import { block, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbModName, rbObjClass, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import type { Block } from "@blazetrails/redis-client";
import type { CommandHost, Key } from "../commands.js";
import { TopLevel } from "@blazetrails/ruby-compat/object";

type StringsHost = CommandHost & {
  mset(...args: unknown[]): Promise<unknown>;
  msetnx(...args: unknown[]): Promise<boolean>;
  mget(...keys: unknown[]): Promise<unknown>;
};

export const Strings = {
  decr(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["decr", key]);
  },

  decrby(this: CommandHost, key: Key, decrement: unknown): Promise<number> {
    return this.sendCommand(["decrby", key, kernelInteger(decrement)]);
  },

  incr(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["incr", key]);
  },

  incrby(this: CommandHost, key: Key, increment: unknown): Promise<number> {
    return this.sendCommand(["incrby", key, kernelInteger(increment)]);
  },

  incrbyfloat(this: CommandHost, key: Key, increment: unknown): Promise<number> {
    return this.sendCommand(
      ["incrbyfloat", key, kernelFloat(increment)],
      TopLevel.Redis!.Commands.Floatify,
    );
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  increx(
    this: CommandHost,
    key: Key,
    {
      by = null,
      lbound = null,
      ubound = null,
      saturate = null,
      ex = null,
      px = null,
      exat = null,
      pxat = null,
      persist = null,
      enx = null,
      ...rest
    }: {
      by?: number | null;
      lbound?: number | null;
      ubound?: number | null;
      saturate?: boolean | null;
      ex?: number | null;
      px?: number | null;
      exat?: number | null;
      pxat?: number | null;
      persist?: boolean | null;
      enx?: boolean | null;
    } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    if (
      [ex, px, exat, pxat, persist].filter((option) => option != null && option !== false).length >
      1
    ) {
      throw new ArgumentError("ex, px, exat, pxat and persist are mutually exclusive");
    }
    if (enx && persist) throw new ArgumentError("enx is incompatible with persist");
    if (enx && !(ex != null || px != null || exat != null || pxat != null)) {
      throw new ArgumentError("enx requires one of ex, px, exat or pxat");
    }

    let floatMode: boolean;
    if (by == null || Number.isInteger(by)) {
      floatMode = false;
    } else if (typeof by === "number") {
      floatMode = true;
    } else {
      throw new TypeError(
        `by must be an Integer (BYINT) or a Float (BYFLOAT), got ${rbModName(rbObjClass(by)) as string}`,
      );
    }

    const args: unknown[] = ["increx", key];
    if (by != null) args.push(floatMode ? "BYFLOAT" : "BYINT", by);
    if (lbound != null) args.push("LBOUND", Strings.increxBound("lbound", lbound, floatMode));
    if (ubound != null) args.push("UBOUND", Strings.increxBound("ubound", ubound, floatMode));
    if (saturate) args.push("SATURATE");
    if (ex != null) args.push("EX", kernelInteger(ex));
    if (px != null) args.push("PX", kernelInteger(px));
    if (exat != null) args.push("EXAT", kernelInteger(exat));
    if (pxat != null) args.push("PXAT", kernelInteger(pxat));
    if (persist) args.push("PERSIST");
    if (enx) args.push("ENX");

    if (floatMode) {
      return this.sendCommand(args, (reply) =>
        Array.isArray(reply) ? reply.map(TopLevel.Redis!.Commands.Floatify) : reply,
      );
    } else {
      return this.sendCommand(args);
    }
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  set(
    this: CommandHost,
    key: Key,
    value: unknown,
    {
      ex = null,
      px = null,
      exat = null,
      pxat = null,
      nx = null,
      xx = null,
      ifeq = null,
      ifne = null,
      ifdeq = null,
      ifdne = null,
      keepttl = null,
      get = null,
      ...rest
    }: {
      ex?: number | null;
      px?: number | null;
      exat?: number | null;
      pxat?: number | null;
      nx?: boolean | null;
      xx?: boolean | null;
      ifeq?: unknown;
      ifne?: unknown;
      ifdeq?: unknown;
      ifdne?: unknown;
      keepttl?: boolean | null;
      get?: boolean | null;
    } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    const activeConditions = [
      Boolean(nx),
      Boolean(xx),
      ifeq != null,
      ifne != null,
      ifdeq != null,
      ifdne != null,
    ];
    if (activeConditions.filter((active) => active).length > 1) {
      throw new ArgumentError("nx, xx, ifeq, ifne, ifdeq, and ifdne are mutually exclusive");
    }

    const args: unknown[] = ["set", key, rbObjAsString(value)];
    if (ex != null) args.push("EX", kernelInteger(ex));
    if (px != null) args.push("PX", kernelInteger(px));
    if (exat != null) args.push("EXAT", kernelInteger(exat));
    if (pxat != null) args.push("PXAT", kernelInteger(pxat));
    if (nx) args.push("NX");
    if (xx) args.push("XX");
    if (ifeq != null) args.push("IFEQ", rbObjAsString(ifeq));
    if (ifne != null) args.push("IFNE", rbObjAsString(ifne));
    if (ifdeq != null) args.push("IFDEQ", rbObjAsString(ifdeq));
    if (ifdne != null) args.push("IFDNE", rbObjAsString(ifdne));
    if (keepttl) args.push("KEEPTTL");
    if (get) args.push("GET");

    if (!get && activeConditions.some((active) => active)) {
      return this.sendCommand(args, TopLevel.Redis!.Commands.BoolifySet);
    } else {
      return this.sendCommand(args);
    }
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  delex(
    this: CommandHost,
    key: Key,
    {
      ifeq = null,
      ifne = null,
      ifdeq = null,
      ifdne = null,
      ...rest
    }: { ifeq?: unknown; ifne?: unknown; ifdeq?: unknown; ifdne?: unknown } = {},
  ): Promise<number> {
    rbGetKwargs(rest, []);
    if ([ifeq, ifne, ifdeq, ifdne].filter((option) => option != null).length > 1) {
      throw new ArgumentError("ifeq, ifne, ifdeq, and ifdne are mutually exclusive");
    }

    const args: unknown[] = ["delex", key];
    if (ifeq != null) args.push("IFEQ", rbObjAsString(ifeq));
    if (ifne != null) args.push("IFNE", rbObjAsString(ifne));
    if (ifdeq != null) args.push("IFDEQ", rbObjAsString(ifdeq));
    if (ifdne != null) args.push("IFDNE", rbObjAsString(ifdne));

    return this.sendCommand(args);
  },

  setex(this: CommandHost, key: Key, ttl: unknown, value: unknown): Promise<string> {
    return this.sendCommand(["setex", key, kernelInteger(ttl), rbObjAsString(value)]);
  },

  psetex(this: CommandHost, key: Key, ttl: unknown, value: unknown): Promise<string> {
    return this.sendCommand(["psetex", key, kernelInteger(ttl), rbObjAsString(value)]);
  },

  setnx(this: CommandHost, key: Key, value: unknown): Promise<boolean> {
    return this.sendCommand(["setnx", key, rbObjAsString(value)], TopLevel.Redis!.Commands.Boolify);
  },

  mset(this: CommandHost, ...args: unknown[]): Promise<string> {
    return this.sendCommand(["mset", ...args]);
  },

  mappedMset(
    this: StringsHost,
    hash: Record<string, unknown> | Map<unknown, unknown>,
  ): Promise<unknown> {
    return this.mset((hash instanceof Map ? [...hash] : Object.entries(hash)).flat());
  },

  msetnx(this: CommandHost, ...args: unknown[]): Promise<boolean> {
    return this.sendCommand(["msetnx", ...args], TopLevel.Redis!.Commands.Boolify);
  },

  mappedMsetnx(
    this: StringsHost,
    hash: Record<string, unknown> | Map<unknown, unknown>,
  ): Promise<boolean> {
    return this.msetnx((hash instanceof Map ? [...hash] : Object.entries(hash)).flat());
  },

  get(this: CommandHost, key: Key): Promise<string | null> {
    return this.sendCommand(["get", key]);
  },

  mget(this: CommandHost, ...keys: unknown[]): Promise<unknown> {
    const blk = rbBlockGivenP(keys.at(-1)) ? (keys.pop() as Block) : undefined;
    keys = keys.flat(1);
    return this.sendCommand(["mget", ...keys], blk);
  },

  mappedMget(this: StringsHost, ...keys: Key[]): Promise<unknown> {
    return this.mget(
      ...keys,
      block((reply: unknown) => {
        if (Array.isArray(reply)) {
          return Object.fromEntries(keys.map((key, i) => [key, reply[i]]));
        } else {
          return reply;
        }
      }),
    );
  },

  setrange(this: CommandHost, key: Key, offset: unknown, value: unknown): Promise<number> {
    return this.sendCommand(["setrange", key, kernelInteger(offset), rbObjAsString(value)]);
  },

  getrange(this: CommandHost, key: Key, start: unknown, stop: unknown): Promise<string> {
    return this.sendCommand(["getrange", key, kernelInteger(start), kernelInteger(stop)]);
  },

  append(this: CommandHost, key: Key, value: unknown): Promise<number> {
    return this.sendCommand(["append", key, value]);
  },

  getset(this: CommandHost, key: Key, value: unknown): Promise<string | null> {
    return this.sendCommand(["getset", key, rbObjAsString(value)]);
  },

  getdel(this: CommandHost, key: Key): Promise<string | null> {
    return this.sendCommand(["getdel", key]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  getex(
    this: CommandHost,
    key: Key,
    {
      ex = null,
      px = null,
      exat = null,
      pxat = null,
      persist = false,
      ...rest
    }: {
      ex?: number | null;
      px?: number | null;
      exat?: number | null;
      pxat?: number | null;
      persist?: boolean;
    } = {},
  ): Promise<string | null> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["getex", key];
    if (ex != null) args.push("EX", kernelInteger(ex));
    if (px != null) args.push("PX", kernelInteger(px));
    if (exat != null) args.push("EXAT", kernelInteger(exat));
    if (pxat != null) args.push("PXAT", kernelInteger(pxat));
    if (persist) args.push("PERSIST");

    return this.sendCommand(args);
  },

  digest(this: CommandHost, key: Key): Promise<string | null> {
    return this.sendCommand(["digest", key]);
  },

  strlen(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["strlen", key]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  lcs(
    this: CommandHost,
    key1: Key,
    key2: Key,
    {
      len = false,
      idx = false,
      minmatchlen = null,
      withmatchlen = false,
      ...rest
    }: {
      len?: boolean;
      idx?: boolean;
      minmatchlen?: number | null;
      withmatchlen?: boolean;
    } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["lcs", key1, key2];
    if (len) args.push("LEN");
    if (idx) args.push("IDX");
    if (minmatchlen != null) args.push("MINMATCHLEN", kernelInteger(minmatchlen));
    if (withmatchlen) args.push("WITHMATCHLEN");

    if (idx) {
      return this.sendCommand(args, TopLevel.Redis!.Commands.Hashify);
    } else {
      return this.sendCommand(args);
    }
  },

  /** @internal */
  increxBound(name: string, value: number, floatMode: boolean): number {
    if (floatMode) return kernelFloat(value);
    if (!Number.isInteger(value)) {
      throw new TypeError(
        `${name} must be an Integer in integer mode, got ${rbModName(rbObjClass(value)) as string}`,
      );
    }

    return value;
  },
};
