import { toEnum, type Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { Block } from "@blazetrails/redis-client";
import type { CommandHost, Key } from "../commands.js";
import { TopLevel } from "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export type ScanOptions = {
  match?: string | null;
  count?: number | null;
  type?: string | null;
  novalues?: boolean;
};

type ExpireOptions = {
  nx?: boolean | null;
  xx?: boolean | null;
  gt?: boolean | null;
  lt?: boolean | null;
};

export type SortOptions = {
  by?: string | null;
  limit?: [number, number] | null;
  get?: string | string[] | null;
  order?: string | null;
  store?: Key | null;
};

type KeysHost = CommandHost & {
  scan(cursor: unknown, options?: ScanOptions): Promise<[string, string[]]>;
  _client?: { db: number; timeout: number };
};

export const Keys = {
  scan(this: CommandHost, cursor: unknown, options: ScanOptions = {}): Promise<[string, string[]]> {
    return Keys._scan.call(this, "scan", cursor, [], options);
  },

  scanEach(
    this: KeysHost,
    options: ScanOptions = {},
    block: ((key: string) => unknown) | null = null,
  ): Promise<void> | Enumerator {
    if (!block) return toEnum(this, "scanEach", options);

    return (async () => {
      let cursor: unknown = 0;
      for (;;) {
        let keys: string[];
        [cursor, keys] = await this.scan(cursor, options);
        for (const key of keys) await block(key);
        if (cursor === "0") break;
      }
    })();
  },

  persist(this: CommandHost, key: Key): Promise<boolean> {
    return this.sendCommand(["persist", key], TopLevel.Redis!.Commands.Boolify);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  expire(
    this: CommandHost,
    key: Key,
    seconds: unknown,
    { nx = null, xx = null, gt = null, lt = null, ...rest }: ExpireOptions = {},
  ): Promise<boolean> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["expire", key, kernelInteger(seconds)];
    if (nx) args.push("NX");
    if (xx) args.push("XX");
    if (gt) args.push("GT");
    if (lt) args.push("LT");

    return this.sendCommand(args, TopLevel.Redis!.Commands.Boolify);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  expireat(
    this: CommandHost,
    key: Key,
    unixTime: unknown,
    { nx = null, xx = null, gt = null, lt = null, ...rest }: ExpireOptions = {},
  ): Promise<boolean> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["expireat", key, kernelInteger(unixTime)];
    if (nx) args.push("NX");
    if (xx) args.push("XX");
    if (gt) args.push("GT");
    if (lt) args.push("LT");

    return this.sendCommand(args, TopLevel.Redis!.Commands.Boolify);
  },

  expiretime(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["expiretime", key]);
  },

  ttl(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["ttl", key]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  pexpire(
    this: CommandHost,
    key: Key,
    milliseconds: unknown,
    { nx = null, xx = null, gt = null, lt = null, ...rest }: ExpireOptions = {},
  ): Promise<boolean> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["pexpire", key, kernelInteger(milliseconds)];
    if (nx) args.push("NX");
    if (xx) args.push("XX");
    if (gt) args.push("GT");
    if (lt) args.push("LT");

    return this.sendCommand(args, TopLevel.Redis!.Commands.Boolify);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  pexpireat(
    this: CommandHost,
    key: Key,
    msUnixTime: unknown,
    { nx = null, xx = null, gt = null, lt = null, ...rest }: ExpireOptions = {},
  ): Promise<boolean> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["pexpireat", key, kernelInteger(msUnixTime)];
    if (nx) args.push("NX");
    if (xx) args.push("XX");
    if (gt) args.push("GT");
    if (lt) args.push("LT");

    return this.sendCommand(args, TopLevel.Redis!.Commands.Boolify);
  },

  pexpiretime(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["pexpiretime", key]);
  },

  pttl(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["pttl", key]);
  },

  dump(this: CommandHost, key: Key): Promise<string | null> {
    return this.sendCommand(["dump", key]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  restore(
    this: CommandHost,
    key: Key,
    ttl: number,
    serializedValue: unknown,
    { replace = null, ...rest }: { replace?: boolean | null } = {},
  ): Promise<string> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["restore", key, ttl, serializedValue];
    if (replace) args.push("REPLACE");

    return this.sendCommand(args);
  },

  migrate(
    this: KeysHost,
    key: Key | Key[],
    options: {
      host?: string;
      port?: number;
      db?: number;
      timeout?: number;
      copy?: boolean;
      replace?: boolean;
    },
  ): Promise<string> {
    const args: unknown[] = ["migrate"];
    args.push(
      options.host ??
        (() => {
          throw new RuntimeError(":host not specified");
        })(),
    );
    args.push(
      options.port ??
        (() => {
          throw new RuntimeError(":port not specified");
        })(),
    );
    args.push(typeof key === "string" ? key : "");
    args.push(Math.trunc(Number(options.db ?? this._client!.db)));
    args.push(Math.trunc(Number(options.timeout ?? this._client!.timeout)));
    if (options.copy) args.push("COPY");
    if (options.replace) args.push("REPLACE");
    if (Array.isArray(key)) args.push("KEYS", ...key);

    return this.sendCommand(args);
  },

  del(this: CommandHost, ...keys: unknown[]): Promise<number> {
    keys = keys.flat(1);
    if (keys.length === 0) return Promise.resolve(0);

    return this.sendCommand(["del", ...keys]);
  },

  unlink(this: CommandHost, ...keys: unknown[]): Promise<number> {
    keys = keys.flat(1);
    if (keys.length === 0) return Promise.resolve(0);

    return this.sendCommand(["unlink", ...keys]);
  },

  exists(this: CommandHost, ...keys: unknown[]): Promise<number> {
    return this.sendCommand(["exists", ...keys]);
  },

  isExists(this: CommandHost, ...keys: unknown[]): Promise<boolean> {
    return this.sendCommand(["exists", ...keys], (value) => (value as number) > 0);
  },

  keys(this: CommandHost, pattern: string = "*"): Promise<string[]> {
    return this.sendCommand(["keys", pattern], (reply) => {
      if (typeof reply === "string") {
        return reply.split(" ").filter((key) => key !== "");
      } else {
        return reply;
      }
    });
  },

  move(this: CommandHost, key: Key, db: number): Promise<boolean> {
    return this.sendCommand(["move", key, db], TopLevel.Redis!.Commands.Boolify);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  copy(
    this: CommandHost,
    source: Key,
    destination: Key,
    { db = null, replace = false, ...rest }: { db?: number | null; replace?: boolean } = {},
  ): Promise<boolean> {
    rbGetKwargs(rest, []);
    const command: unknown[] = ["copy", source, destination];
    if (db != null) command.push("DB", db);
    if (replace) command.push("REPLACE");

    return this.sendCommand(command, TopLevel.Redis!.Commands.Boolify);
  },

  object(this: CommandHost, ...args: unknown[]): Promise<unknown> {
    return this.sendCommand(["object", ...args]);
  },

  randomkey(this: CommandHost): Promise<string | null> {
    return this.sendCommand(["randomkey"]);
  },

  rename(this: CommandHost, oldName: Key, newName: Key): Promise<string> {
    return this.sendCommand(["rename", oldName, newName]);
  },

  renamenx(this: CommandHost, oldName: Key, newName: Key): Promise<boolean> {
    return this.sendCommand(["renamenx", oldName, newName], TopLevel.Redis!.Commands.Boolify);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  sort(this: CommandHost, key: Key, options: SortOptions = {}): Promise<unknown> {
    rbGetKwargs(options, ["by", "limit", "get", "order", "store"]);
    return Keys._sort.call(this, "sort", key, options);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  sortRo(this: CommandHost, key: Key, options: Omit<SortOptions, "store"> = {}): Promise<unknown> {
    rbGetKwargs(options, ["by", "limit", "get", "order"]);
    return Keys._sort.call(this, "sort_ro", key, options);
  },

  type(this: CommandHost, key: Key): Promise<string> {
    return this.sendCommand(["type", key]);
  },

  /** @internal */
  _sort(
    this: CommandHost,
    command: string,
    key: Key,
    { by = null, limit = null, get = null, order = null, store = null }: SortOptions,
  ): Promise<unknown> {
    const args: unknown[] = [command, key];
    if (by != null) args.push("BY", by);

    if (limit != null) {
      args.push("LIMIT");
      args.push(...limit);
    }

    const gets = get == null ? [] : Array.isArray(get) ? get : [get];
    for (const item of gets) {
      args.push("GET", item);
    }

    if (order != null) args.push(...order.split(" ").filter((part) => part !== ""));
    if (store != null) args.push("STORE", store);

    return this.sendCommand(args, (reply) => {
      if (gets.length > 1 && store == null) {
        if (reply == null) return null;
        const slices: unknown[][] = [];
        for (let i = 0; i < (reply as unknown[]).length; i += gets.length) {
          slices.push((reply as unknown[]).slice(i, i + gets.length));
        }
        return slices;
      } else {
        return reply;
      }
    });
  },

  /**
   * @internal
   * @inventedArm rbGetKwargs — PERMANENT
   */
  _scan(
    this: CommandHost,
    command: string,
    cursor: unknown,
    args: unknown[],
    { match = null, count = null, type = null, novalues = false, ...rest }: ScanOptions = {},
    block?: Block | null,
  ): Promise<[string, string[]]> {
    rbGetKwargs(rest, []);
    args.push(cursor);
    if (match != null) args.push("MATCH", match);
    if (count != null) args.push("COUNT", kernelInteger(count));
    if (type != null) args.push("TYPE", type);
    if (novalues) args.push("NOVALUES");

    return this.sendCommand([command, ...args], block);
  },
};
