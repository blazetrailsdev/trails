import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import type { CommandHost, Key } from "../commands.js";
import { TopLevel } from "@blazetrails/ruby-compat/object";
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

  sinter(this: CommandHost, ...keys: unknown[]): Promise<string[]> {
    keys = keys.flat(1);
    return this.sendCommand(["sinter", ...keys]);
  },

  sintercard(
    this: CommandHost,
    keys: unknown[],
    { limit = null }: { limit?: number | null } = {},
  ): Promise<number> {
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

  sscan(
    this: CommandHost,
    key: Key,
    cursor: unknown,
    options: ScanOptions = {},
  ): Promise<[string, string[]]> {
    return Keys._scan.call(this, "sscan", cursor, [key], options);
  },

  async sscanEach(
    this: SetsHost,
    key: Key,
    options: ScanOptions,
    block: (member: string) => unknown,
  ): Promise<void> {
    let cursor: unknown = 0;
    for (;;) {
      let keys: string[];
      [cursor, keys] = await this.sscan(key, cursor, options);
      for (const member of keys) await block(member);
      if (cursor === "0") break;
    }
  },
};
