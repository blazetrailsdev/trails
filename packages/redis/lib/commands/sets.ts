import { toEnum, type Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import type { CommandHost, Key } from "../commands.js";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Hashes, type ExpireCondition, type TtlOptions } from "./hashes.js";
import { Keys, type ScanOptions } from "./keys.js";

type SetsHost = CommandHost & {
  sscan(key: Key, cursor: unknown, options?: ScanOptions): Promise<[string, string[]]>;
};

export const Sets = {
  scard(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["scard", key]);
  },

  sadd(this: CommandHost, key: Key, ...members: unknown[]): Promise<number> {
    members = members.flat(1);
    return this.sendCommand(["sadd", key, ...members]);
  },

  isSadd(this: CommandHost, key: Key, ...members: unknown[]): Promise<boolean> {
    members = members.flat(1);
    return this.sendCommand(["sadd", key, ...members], TopLevel.Redis!.Commands.Boolify);
  },

  srem(this: CommandHost, key: Key, ...members: unknown[]): Promise<number> {
    members = members.flat(1);
    return this.sendCommand(["srem", key, ...members]);
  },

  isSrem(this: CommandHost, key: Key, ...members: unknown[]): Promise<boolean> {
    members = members.flat(1);
    return this.sendCommand(["srem", key, ...members], TopLevel.Redis!.Commands.Boolify);
  },

  spop(this: CommandHost, key: Key, count: unknown = null): Promise<unknown> {
    if (count == null) {
      return this.sendCommand(["spop", key]);
    } else {
      return this.sendCommand(["spop", key, kernelInteger(count)]);
    }
  },

  srandmember(this: CommandHost, key: Key, count: unknown = null): Promise<unknown> {
    if (count == null) {
      return this.sendCommand(["srandmember", key]);
    } else {
      return this.sendCommand(["srandmember", key, count]);
    }
  },

  smove(this: CommandHost, source: Key, destination: Key, member: unknown): Promise<boolean> {
    return this.sendCommand(
      ["smove", source, destination, member],
      TopLevel.Redis!.Commands.Boolify,
    );
  },

  sismember(this: CommandHost, key: Key, member: unknown): Promise<boolean> {
    return this.sendCommand(["sismember", key, member], TopLevel.Redis!.Commands.Boolify);
  },

  smismember(this: CommandHost, key: Key, ...members: unknown[]): Promise<boolean[]> {
    members = members.flat(1);
    return this.sendCommand(["smismember", key, ...members], (reply) =>
      (reply as unknown[]).map(TopLevel.Redis!.Commands.Boolify),
    );
  },

  smembers(this: CommandHost, key: Key): Promise<string[]> {
    return this.sendCommand(["smembers", key]);
  },

  sdiff(this: CommandHost, ...keys: unknown[]): Promise<string[]> {
    keys = keys.flat(1);
    return this.sendCommand(["sdiff", ...keys]);
  },

  sdiffstore(this: CommandHost, destination: Key, ...keys: unknown[]): Promise<number> {
    keys = keys.flat(1);
    return this.sendCommand(["sdiffstore", destination, ...keys]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  sdiffcard(this: CommandHost, ...keys: unknown[]): Promise<number> {
    const { limit, ...rest } = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as {
      limit?: number | null;
    };
    rbGetKwargs(rest, []);
    keys = keys.flat(1);
    const args: unknown[] = ["sdiffcard", keys.length, ...keys];
    if (limit != null) args.push("LIMIT", kernelInteger(limit));
    return this.sendCommand(args);
  },

  sinter(this: CommandHost, ...keys: unknown[]): Promise<string[]> {
    keys = keys.flat(1);
    return this.sendCommand(["sinter", ...keys]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  sintercard(this: CommandHost, ...keys: unknown[]): Promise<number> {
    const { limit, ...rest } = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as {
      limit?: number | null;
    };
    rbGetKwargs(rest, []);
    keys = keys.flat(1);
    const args: unknown[] = ["sintercard", keys.length, ...keys];
    if (limit != null) args.push("LIMIT", kernelInteger(limit));
    return this.sendCommand(args);
  },

  sinterstore(this: CommandHost, destination: Key, ...keys: unknown[]): Promise<number> {
    keys = keys.flat(1);
    return this.sendCommand(["sinterstore", destination, ...keys]);
  },

  sunion(this: CommandHost, ...keys: unknown[]): Promise<string[]> {
    keys = keys.flat(1);
    return this.sendCommand(["sunion", ...keys]);
  },

  sunionstore(this: CommandHost, destination: Key, ...keys: unknown[]): Promise<number> {
    keys = keys.flat(1);
    return this.sendCommand(["sunionstore", destination, ...keys]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  sunioncard(this: CommandHost, ...keys: unknown[]): Promise<number> {
    const { approx, limit, ...rest } = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as {
      approx?: boolean;
      limit?: number | null;
    };
    rbGetKwargs(rest, []);
    keys = keys.flat(1);
    const args: unknown[] = ["sunioncard", keys.length, ...keys];
    if (approx) args.push("APPROX");
    if (limit != null) args.push("LIMIT", kernelInteger(limit));
    return this.sendCommand(args);
  },

  sscan(
    this: CommandHost,
    key: Key,
    cursor: unknown,
    options: ScanOptions = {},
  ): Promise<[string, string[]]> {
    return Keys._scan.call(this, "sscan", cursor, [key], options);
  },

  sscanEach(
    this: SetsHost,
    key: Key,
    options: ScanOptions = {},
    block: ((member: string) => unknown) | null = null,
  ): Promise<void> | Enumerator {
    if (!block) return toEnum(this, "sscanEach", key, options);

    return (async () => {
      let cursor: unknown = 0;
      for (;;) {
        let keys: string[];
        [cursor, keys] = await this.sscan(key, cursor, options);
        for (const member of keys) await block(member);
        if (cursor === "0") break;
      }
    })();
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  sexpire(this: CommandHost, key: Key, ttl: unknown, ...members: unknown[]): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(members.at(-1), Hash) ? members.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    members = members.flat(1);
    const args: unknown[] = ["sexpire", key, kernelInteger(ttl)];
    args.push(...Hashes.hashFieldExpirationCondition(nx, xx, gt, lt));
    args.push("MEMBERS", members.length, ...members);

    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  spexpire(this: CommandHost, key: Key, ttl: unknown, ...members: unknown[]): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(members.at(-1), Hash) ? members.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    members = members.flat(1);
    const args: unknown[] = ["spexpire", key, kernelInteger(ttl)];
    args.push(...Hashes.hashFieldExpirationCondition(nx, xx, gt, lt));
    args.push("MEMBERS", members.length, ...members);

    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  sexpireat(
    this: CommandHost,
    key: Key,
    unixTimeSeconds: unknown,
    ...members: unknown[]
  ): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(members.at(-1), Hash) ? members.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    members = members.flat(1);
    const args: unknown[] = ["sexpireat", key, kernelInteger(unixTimeSeconds)];
    args.push(...Hashes.hashFieldExpirationCondition(nx, xx, gt, lt));
    args.push("MEMBERS", members.length, ...members);

    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  spexpireat(
    this: CommandHost,
    key: Key,
    unixTimeMilliseconds: unknown,
    ...members: unknown[]
  ): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(members.at(-1), Hash) ? members.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    members = members.flat(1);
    const args: unknown[] = ["spexpireat", key, kernelInteger(unixTimeMilliseconds)];
    args.push(...Hashes.hashFieldExpirationCondition(nx, xx, gt, lt));
    args.push("MEMBERS", members.length, ...members);

    return this.sendCommand(args);
  },

  sttl(this: CommandHost, key: Key, ...members: unknown[]): Promise<number[]> {
    members = members.flat(1);
    return this.sendCommand(["sttl", key, "MEMBERS", members.length, ...members]);
  },

  spttl(this: CommandHost, key: Key, ...members: unknown[]): Promise<number[]> {
    members = members.flat(1);
    return this.sendCommand(["spttl", key, "MEMBERS", members.length, ...members]);
  },

  sexpiretime(this: CommandHost, key: Key, ...members: unknown[]): Promise<number[]> {
    members = members.flat(1);
    return this.sendCommand(["sexpiretime", key, "MEMBERS", members.length, ...members]);
  },

  spexpiretime(this: CommandHost, key: Key, ...members: unknown[]): Promise<number[]> {
    members = members.flat(1);
    return this.sendCommand(["spexpiretime", key, "MEMBERS", members.length, ...members]);
  },

  spersist(this: CommandHost, key: Key, ...members: unknown[]): Promise<number[]> {
    members = members.flat(1);
    return this.sendCommand(["spersist", key, "MEMBERS", members.length, ...members]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  saddex(this: CommandHost, key: Key, ...members: unknown[]): Promise<number> {
    const { mnx, mxx, ex, px, exat, pxat, keepttl, ...rest } = (
      rbObjIsKindOf(members.at(-1), Hash) ? members.pop() : {}
    ) as TtlOptions & { mnx?: boolean | null; mxx?: boolean | null; keepttl?: boolean };
    rbGetKwargs(rest, []);
    if (mnx && mxx) throw new ArgumentError("mnx and mxx are mutually exclusive");

    if ([ex, px, exat, pxat, keepttl || null].filter((option) => option != null).length > 1) {
      throw new ArgumentError("ex, px, exat, pxat, and keepttl are mutually exclusive");
    }

    members = members.flat(1);
    const args: unknown[] = ["saddex", key];
    if (mnx) args.push("MNX");
    if (mxx) args.push("MXX");
    if (ex != null) args.push("EX", kernelInteger(ex));
    if (px != null) args.push("PX", kernelInteger(px));
    if (exat != null) args.push("EXAT", kernelInteger(exat));
    if (pxat != null) args.push("PXAT", kernelInteger(pxat));
    if (keepttl) args.push("KEEPTTL");
    args.push("MEMBERS", members.length, ...members);

    return this.sendCommand(args);
  },
};
