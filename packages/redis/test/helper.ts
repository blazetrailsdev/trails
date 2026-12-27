import {
  CannotConnectError,
  Distributed as RedisDistributed,
  Redis,
  type RedisOptions,
} from "@blazetrails/redis";
import {
  equals,
  greaterThan,
  greaterThanOrEqual,
  lessThan,
  lessThanOrEqual,
  type Comparable,
} from "@blazetrails/ruby-compat/comparable";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { expect } from "vitest";
import { RedisMock, type Commands, type Session } from "./support/redis-mock.js";

const url = new URL(process.env.REDIS_URL ?? "redis://127.0.0.1:6381");

export const PORT = Number(url.port || 6379);
export const MODULES_PORT = Number(process.env.REDIS_MODULES_PORT ?? PORT);
export const DB = 15;
export const TIMEOUT = Number(process.env.TIMEOUT ?? 1.0);
export const LOW_TIMEOUT = Number(process.env.LOW_TIMEOUT ?? 0.01);
export const PROTOCOL = Number(process.env.PROTOCOL ?? 3);
export const OPTIONS: RedisOptions = Object.freeze({ port: PORT, db: DB, timeout: TIMEOUT });
export const NODES = Object.freeze([`redis://127.0.0.1:${PORT}/${DB}`]);

export class Version implements Comparable {
  parts: string[];

  constructor(version: unknown) {
    this.parts = version instanceof Version ? version.parts : String(version).split(".");
  }

  compareTo(other: unknown): number {
    const o = new Version(other);
    const length = Math.max(this.parts.length, o.parts.length);
    for (let i = 0; i < length; i++) {
      const a = this.parts[i];
      const b = o.parts[i];

      if (a == null) return -1;
      if (b == null) return +1;
      if (a !== b) return Math.sign((parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));
    }

    return 0;
  }

  declare lessThan: typeof lessThan;
  declare lessThanOrEqual: typeof lessThanOrEqual;
  declare greaterThan: typeof greaterThan;
  declare greaterThanOrEqual: typeof greaterThanOrEqual;
  declare equals: typeof equals;
}
Object.assign(Version.prototype, {
  lessThan,
  lessThanOrEqual,
  greaterThan,
  greaterThanOrEqual,
  equals,
});

type AnyClient = Redis | RedisDistributed;

export async function assertRaises<E extends Error>(
  klass: abstract new (...args: never[]) => E,
  block: () => unknown,
): Promise<E> {
  try {
    await block();
  } catch (error) {
    expect(error).toBeInstanceOf(klass);
    return error as E;
  }
  return expect.unreachable();
}

export abstract class Generic<R extends AnyClient = AnyClient> {
  redis!: R;
  skip: ((note?: string) => never) | null = null;

  get r(): R {
    return this.redis;
  }

  async setup(context: { skip: (note?: string) => never }): Promise<void> {
    this.skip = context.skip;
    this.redis = await this.init(await this._newClient());
  }

  async teardown(): Promise<void> {
    await this.redis?.close();
  }

  async init(redis: R): Promise<R> {
    try {
      await redis.select(14);
      await redis.flushdb();
      await redis.select(15);
      await redis.flushdb();
      return redis;
    } catch (error) {
      if (!(error instanceof CannotConnectError)) throw error;

      throw new Error(
        `Cannot connect to Redis.\n\nMake sure Redis is running on localhost, port ${PORT}.\nThis testing suite connects to the database 15.\n\nTry this once:\n\n  $ make clean\n\nThen run the build again:\n\n  $ make`,
        { cause: error },
      );
    }
  }

  redisMock(
    commands: Commands,
    options: (RedisOptions & { concurrent?: boolean }) | ((redis: R) => unknown) = {},
    block?: (redis: R) => unknown,
  ): Promise<unknown> {
    if (typeof options === "function") {
      block = options;
      options = {};
    }
    const opts = options;
    return RedisMock.start(commands, opts, async (port) => {
      const { concurrent: _, ...rest } = opts;
      const redis = await this._newClient({ ...rest, port });
      try {
        return await block!(redis);
      } finally {
        await redis.close();
      }
    });
  }

  redisMockWithHandler(
    handler: (session: Session) => unknown,
    options: (RedisOptions & { concurrent?: boolean }) | ((redis: R) => unknown) = {},
    block?: (redis: R) => unknown,
  ): Promise<unknown> {
    if (typeof options === "function") {
      block = options;
      options = {};
    }
    const opts = options;
    return RedisMock.startWithHandler(handler, opts, async (port) => {
      const { concurrent: _, ...rest } = opts;
      const redis = await this._newClient({ ...rest, port });
      try {
        return await block!(redis);
      } finally {
        await redis.close();
      }
    });
  }

  assertInRange(range: [number, number], value: number): void {
    expect(
      value >= range[0] && value <= range[1],
      `expected ${value} to be in ${range[0]}..${range[1]}`,
    ).toBe(true);
  }

  async targetVersion(target: string, block: () => unknown): Promise<void> {
    if ((await this.version()).lessThan(target)) {
      if (this.skip) this.skip(`Requires Redis > ${target}`);
    } else {
      await block();
    }
  }

  async withDb(index: number, block: () => unknown): Promise<void> {
    await this.r.select(index);
    await block();
  }

  async omitVersion(minVer: string): Promise<void> {
    if ((await this.version()).lessThan(minVer)) this.skip?.(`Requires Redis > ${minVer}`);
  }

  async requireModule(name: string): Promise<void> {
    const client: Redis = this.redis instanceof Redis ? this.redis : this.redis.nodes[0];
    const loaded = ((await client.call("MODULE", "LIST")) as unknown[]).map((mod) =>
      Array.isArray(mod)
        ? Object.fromEntries(mod.flatMap((v, i) => (i % 2 ? [] : [[v, mod[i + 1]]])))["name"]
        : (mod as Record<string, unknown>)["name"],
    );
    if (loaded.includes(name)) return;

    throw new RuntimeError(
      `Redis module ${JSON.stringify(name)} is not loaded but the module test suite requires it. ` +
        `Bring up a module-capable server (Redis >= 8, or \`make start_modules\` for a Redis ` +
        `Stack instance). Modules loaded: ${JSON.stringify(loaded)}.`,
    );
  }

  async version(): Promise<Version> {
    return new Version(((await this.redis.info()) as Record<string, unknown>)["redis_version"]);
  }

  async withAcl(block: (username: string, password: string) => unknown): Promise<void> {
    const admin = (await this._newClient()) as unknown as Redis & {
      acl(...args: unknown[]): Promise<unknown>;
    };
    try {
      await admin.acl(
        "SETUSER",
        "johndoe",
        "on",
        "+ping",
        "+select",
        "+command",
        "+cluster|slots",
        "+cluster|nodes",
        "+cluster|shards",
        "+readonly",
        ">mysecret",
      );
      await block("johndoe", "mysecret");
    } finally {
      await admin.acl("DELUSER", "johndoe");
      await admin.close();
    }
  }

  async withDefaultUserPassword(
    block: (username: string, password: string) => unknown,
  ): Promise<void> {
    const admin = (await this._newClient()) as unknown as Redis & {
      acl(...args: unknown[]): Promise<unknown>;
    };
    try {
      await admin.acl("SETUSER", "default", ">mysecret");
      await block("default", "mysecret");
    } finally {
      await admin.acl("SETUSER", "default", "nopass");
      await admin.close();
    }
  }

  abstract _newClient(options?: RedisOptions): R | Promise<R>;
}

export class Client extends Generic<Redis> {
  protected _formatOptions(options: RedisOptions): RedisOptions {
    return { ...OPTIONS, ...options };
  }

  _newClient(options: RedisOptions = {}): Redis {
    return new Redis({ ...this._formatOptions(options), protocol: PROTOCOL });
  }
}

export class Modules extends Generic<Redis> {
  protected _formatOptions(options: RedisOptions): RedisOptions {
    return { ...OPTIONS, port: MODULES_PORT, ...options };
  }

  _newClient(options: RedisOptions = {}): Redis {
    return new Redis({ ...this._formatOptions(options), protocol: PROTOCOL });
  }
}

export class Sentinel extends Generic<Redis> {
  static readonly MASTER_PORT = String(PORT);
  static readonly SLAVE_PORT = "6382";
  static readonly SENTINEL_PORT = "6400";
  static readonly SENTINEL_PORTS = Object.freeze(["6400", "6401", "6402"]);
  static readonly MASTER_NAME = "master1";
  static readonly LOCALHOST = "127.0.0.1";

  buildSentinelClient(options: RedisOptions = {}): Redis {
    const opts = {
      host: Sentinel.LOCALHOST,
      port: Number(Sentinel.SENTINEL_PORT),
      timeout: TIMEOUT,
    };
    return new Redis({ ...opts, ...options, protocol: PROTOCOL });
  }

  buildSlaveRoleClient(options: RedisOptions = {}): Redis {
    return this._newClient({ ...options, role: "slave" });
  }

  async waitForQuorum(): Promise<void> {
    const redis = this.buildSentinelClient();
    try {
      for (let i = 0; i < 50; i++) {
        const reply = await redis.sentinel("ckquorum", Sentinel.MASTER_NAME).catch(() => null);
        if (String(reply).startsWith("OK 3 usable Sentinels")) return;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new RuntimeError("ckquorum timeout");
    } finally {
      await redis.close();
    }
  }

  protected _formatOptions(options: RedisOptions = {}): RedisOptions {
    return {
      url: `redis://${Sentinel.MASTER_NAME}`,
      sentinels: [{ host: Sentinel.LOCALHOST, port: Number(Sentinel.SENTINEL_PORT) }],
      role: "master",
      timeout: TIMEOUT,
      ...options,
    };
  }

  _newClient(options: RedisOptions = {}): Redis {
    return new Redis({ ...this._formatOptions(options), protocol: PROTOCOL });
  }
}

export class Distributed extends Generic<RedisDistributed> {
  static NODES = NODES;

  override async version(): Promise<Version> {
    return new Version(
      ((await this.redis.info()) as Record<string, unknown>[])[0]["redis_version"],
    );
  }

  _formatOptions(options: RedisOptions): RedisOptions {
    return { timeout: OPTIONS.timeout, ...options };
  }

  _newClient(options: RedisOptions = {}): RedisDistributed | Promise<RedisDistributed> {
    return RedisDistributed.new([...Distributed.NODES], {
      ...this._formatOptions(options),
      protocol: PROTOCOL,
    });
  }
}

export class DistributedModules extends Distributed {
  static override NODES = Object.freeze([`redis://127.0.0.1:${MODULES_PORT}/${DB}`]);

  override _newClient(options: RedisOptions = {}): RedisDistributed | Promise<RedisDistributed> {
    return RedisDistributed.new([...DistributedModules.NODES], {
      ...this._formatOptions(options),
      protocol: PROTOCOL,
    });
  }
}
