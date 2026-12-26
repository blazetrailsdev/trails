import "../constants.redis-cache-store.generated.js";
import { ConnectionPool, type Wrapper } from "@blazetrails/connection-pool";
import * as RedisGem from "@blazetrails/redis";
import { Distributed, PipelinedConnection, Redis, type RedisOptions } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbCmpint } from "@blazetrails/ruby-compat/comparable";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { prepend, rbClassNewInstance, type Included } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbModName, rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";
import { b } from "@blazetrails/ruby-compat/string/b";
import { ActiveSupport } from "../namespaces.js";
import { wrap } from "../core-ext/array/wrap.js";
import { pluck } from "../core-ext/enumerable.js";
import { extractOptionsBang } from "../core-ext/array/extract-options.js";
import { currentErrorReporter } from "../error-reporter.js";
import { Entry } from "./entry.js";
import type { CacheStore } from "./index.js";
import { DeserializationError } from "./deserialization-error.js";
import { LocalCache } from "./strategy/local-cache.js";
import { Store, UNIVERSAL_OPTIONS, inspectOptions, type StoreOptions } from "./store.js";

type RedisClient =
  Redis | Distributed | ConnectionPool<Redis | Distributed> | Wrapper<Redis | Distributed>;

type BuildRedisOptions = {
  redis?: RedisClient | (() => Redis | Distributed) | null;
  url?: string | string[] | null;
} & Omit<RedisOptions, "url">;

type RedisCacheStoreOptions = { errorHandler?: ErrorHandler | null } & StoreOptions;

type ErrorHandler = (args: { method: string; returning: unknown; exception: unknown }) => void;

export const DEFAULT_REDIS_OPTIONS: RedisOptions = {
  connectTimeout: 1,
  readTimeout: 1,
  writeTimeout: 1,
};

export const DEFAULT_ERROR_HANDLER: ErrorHandler = ({ method, returning, exception }) => {
  const logger = Store.logger;
  if (logger) {
    const error = exception as Error;
    logger.error?.(
      `RedisCacheStore: ${method} failed, returned ${rbInspect(returning)}: ${rbModName(error.constructor)}: ${error.message}`,
    );
  }
  currentErrorReporter.report(exception as Error, {
    severity: "warning",
    source: "redis_cache_store.active_support",
  });
};

const SCAN_BATCH_SIZE = 1000;

/** @noRailsEquivalent PERMANENT */
async function _then<T>(
  redis: RedisClient,
  block: (c: Redis | Distributed) => T | Promise<T>,
): Promise<T> {
  if (redis instanceof Redis || redis instanceof Distributed) return await block(redis);
  if (redis instanceof ConnectionPool) return await redis.then(block);
  return await redis.with(block);
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface RedisCacheStore extends Pick<
  Included<typeof LocalCache>,
  "withLocalCache" | "newLocalCache" | "unsetLocalCache" | "localCache" | "middleware"
> {}

export class RedisCacheStore extends Store implements CacheStore {
  static supportsCacheVersioning(): boolean {
    return true;
  }

  static {
    prepend(this, LocalCache);
  }

  static buildRedis(options?: BuildRedisOptions & { sentinels?: undefined }): RedisClient;
  static buildRedis(options: BuildRedisOptions): RedisClient | Promise<Distributed>;
  static buildRedis({ redis = null, url = null, ...redisOptions }: BuildRedisOptions = {}):
    RedisClient | Promise<Distributed> {
    const urls = url == null ? [] : Array.isArray(url) ? url : [url];

    if (typeof redis === "function") {
      return redis();
    } else if (redis) {
      return redis;
    } else if (urls.length > 1) {
      return this.buildRedisDistributedClient({ urls, ...redisOptions });
    } else if (urls.length === 0) {
      return this.buildRedisClient(redisOptions);
    } else {
      return this.buildRedisClient({ url: urls[0], ...redisOptions });
    }
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   */
  private static buildRedisDistributedClient({
    urls,
    ...redisOptions
  }: { urls: string[] } & RedisOptions): Distributed | Promise<Distributed> {
    const dist = Distributed.new([], {
      ...DEFAULT_REDIS_OPTIONS,
      ...redisOptions,
    }) as Distributed;
    const each = (index: number): Distributed | Promise<Distributed> => {
      if (index === urls.length) return dist;
      const added = dist.addNode({ url: urls[index] });
      return added ? added.then(() => each(index + 1)) : each(index + 1);
    };
    return each(0);
  }

  /** @internal */
  private static buildRedisClient(redisOptions: RedisOptions): Redis {
    return new Redis({ ...DEFAULT_REDIS_OPTIONS, ...redisOptions });
  }

  declare protected normalizeKey: (key: unknown, options?: StoreOptions) => Promise<string>;

  /** @internal */
  private _redis!: RedisClient;
  /** @internal */
  private _sentinelOptions: BuildRedisOptions | null = null;
  private _errorHandler: ErrorHandler | null;
  private _supportsExpireNx?: boolean;

  get redis(): RedisClient {
    return this._redis;
  }

  static new<T extends RedisCacheStore>(
    this: { prototype: T },
    options?: RedisCacheStoreOptions & { sentinels?: undefined },
  ): T;
  static new<T extends RedisCacheStore>(
    this: { prototype: T },
    options: RedisCacheStoreOptions,
  ): T | Promise<T>;
  static new(options: RedisCacheStoreOptions = {}): RedisCacheStore | Promise<RedisCacheStore> {
    const store = rbClassNewInstance(this, options);
    const redisOptions = store._sentinelOptions;
    if (redisOptions === null) return store;
    store._sentinelOptions = null;
    return Promise.resolve(this.buildRedis(redisOptions)).then((redis) => {
      store._redis = redis;
      return store;
    });
  }

  /** @inventedArm if — PERMANENT */
  protected constructor({
    errorHandler = DEFAULT_ERROR_HANDLER,
    ...redisOptions
  }: RedisCacheStoreOptions = {}) {
    const universalOptions: StoreOptions = {};
    for (const key of UNIVERSAL_OPTIONS) {
      if (Object.hasOwn(redisOptions, key)) {
        universalOptions[key] = redisOptions[key];
        delete redisOptions[key];
      }
    }
    super(universalOptions);
    const redis = (redisOptions as { redis?: unknown }).redis;

    const alreadyPool =
      (redis != null && redis.constructor === ConnectionPool) ||
      (rbObjRespondTo(redis, "wrappedPool") &&
        (redis as Wrapper).wrappedPool().constructor === ConnectionPool);

    let poolOptions;
    if (
      !alreadyPool &&
      (poolOptions = (this.constructor as typeof RedisCacheStore).retrievePoolOptions(redisOptions))
    ) {
      this._redis = new ConnectionPool<Redis | Distributed>(
        poolOptions,
        () =>
          (this.constructor as typeof RedisCacheStore).buildRedis(redisOptions) as
            Redis | Distributed,
      );
    } else {
      const { redis = null, url, sentinels } = redisOptions as BuildRedisOptions;
      if (redis === null && Array.isArray(url) && url.length > 1 && sentinels !== undefined) {
        this._sentinelOptions = redisOptions as BuildRedisOptions;
      } else {
        this._redis = (this.constructor as typeof RedisCacheStore).buildRedis(
          redisOptions as BuildRedisOptions & { sentinels?: undefined },
        );
      }
    }
    this._errorHandler = errorHandler;
  }

  inspect(): string {
    return `#<${rbModName(this.constructor)} options=${inspectOptions(this.options)} redis=${rbInspect(this.redis)}>`;
  }

  override async readMulti(...names: unknown[]): Promise<Map<unknown, unknown>> {
    if (names.length === 0) return new Map();

    let options = extractOptionsBang(names) as StoreOptions;
    options = this.mergedOptions(options);
    const keys = await Promise.all(names.map((name) => this.normalizeKey(name, options)));

    return await this.instrumentMulti("read_multi", keys, options, async (payload) => {
      const results = await this.readMultiEntries(names, options);
      const hits: string[] = [];
      for (const name of results.keys()) hits.push(await this.normalizeKey(name, options));
      payload.hits = hits;
      return results;
    });
  }

  override async deleteMatched(matcher: unknown, options?: StoreOptions): Promise<void> {
    if (typeof matcher !== "string") {
      throw new ArgumentError(`Only Redis glob strings are supported: ${rbInspect(matcher)}`);
    }
    const pattern = this.namespaceKey(matcher, options);

    await this.instrument("delete_matched", pattern, undefined, async () => {
      await _then(this.redis, async (c) => {
        let cursor: unknown = "0";
        const nodes = c instanceof Distributed ? c.nodes : [c];

        for (const node of nodes) {
          do {
            let keys: string[];
            [cursor, keys] = await node.scan(cursor, { match: pattern, count: SCAN_BATCH_SIZE });
            if (keys.length !== 0) await node.unlink(...keys);
          } while (cursor !== "0");
        }
      });
    });
  }

  override async increment(
    name: string,
    amount = 1,
    options?: StoreOptions,
  ): Promise<number | null> {
    options = this.mergedOptions(options);
    const key = await this.normalizeKey(name, options);
    return await this.instrument("increment", key, { amount }, async () => {
      return await this.failsafe("increment", () => this.changeCounter(key, amount, options));
    });
  }

  override async decrement(
    name: string,
    amount = 1,
    options?: StoreOptions,
  ): Promise<number | null> {
    options = this.mergedOptions(options);
    const key = await this.normalizeKey(name, options);
    return await this.instrument("decrement", key, { amount }, async () => {
      return await this.failsafe("decrement", () => this.changeCounter(key, -amount, options));
    });
  }

  override async cleanup(options?: StoreOptions): Promise<void> {
    await super.cleanup(options);
  }

  override async clear(options?: StoreOptions): Promise<unknown> {
    return await this.failsafe("clear", async () => {
      const namespace = this.mergedOptions(options).namespace;
      if (namespace != null && namespace !== false) {
        return await this.deleteMatched("*", { namespace });
      } else {
        return await _then(this.redis, (c): Promise<unknown> => c.flushdb());
      }
    });
  }

  async stats(): Promise<unknown> {
    return await _then(this.redis, (c): Promise<unknown> => c.info());
  }

  /** @internal */
  private async pipelineEntries<K extends string, T>(
    entries: [K, T][],
    block: (pipe: PipelinedConnection, entries: [K, T][]) => unknown,
  ): Promise<void> {
    await _then(this.redis, async (c) => {
      if (c instanceof Distributed) {
        const grouped = new Map<Redis, [K, T][]>();
        for (const entry of entries) {
          const node = c.nodeFor(entry[0]);
          grouped.set(node, [...(grouped.get(node) ?? []), entry]);
        }
        for (const [node, subEntries] of grouped) {
          await node.pipelined((pipe) => block(pipe, subEntries));
        }
      } else {
        await c.pipelined((pipe) => block(pipe, entries));
      }
    });
  }

  /** @internal */
  protected async readEntry(key: string, options: StoreOptions): Promise<Entry | null> {
    return this.deserializeEntry(await this.readSerializedEntry(key, options), options);
  }

  /** @internal */
  protected async readSerializedEntry(key: string, _options?: StoreOptions): Promise<unknown> {
    return await this.failsafe("read_entry", () => _then(this.redis, (c) => c.get(key)));
  }

  /** @internal */
  protected override async readMultiEntries(
    names: unknown[],
    options: StoreOptions,
  ): Promise<Map<unknown, unknown>> {
    options = this.mergedOptions(options);
    const results = new Map<unknown, unknown>();
    if (names.length === 0) return results;

    const raw = Object.hasOwn(options, "raw") ? options.raw : false;
    const keys: string[] = [];
    for (const name of names) keys.push(await this.normalizeKey(name, options));

    const values = await this.failsafe<unknown[], Record<number, unknown>>(
      "read_multi_entries",
      { returning: {} },
      () => _then(this.redis, (c) => c.mget(...keys) as Promise<unknown[]>),
    );

    for (const [i, name] of names.entries()) {
      const value = values[i];
      if (value != null) {
        const entry = this.deserializeEntry(value, { raw });
        if (!(
          entry == null ||
          entry.isExpired() ||
          entry.isMismatched((await this.normalizeVersion(name, options)) ?? null)
        )) {
          try {
            results.set(name, entry.value);
          } catch (error) {
            if (!(error instanceof DeserializationError)) throw error;
          }
        }
      }
    }
    return results;
  }

  /** @internal */
  protected async writeEntry(key: string, entry: Entry, options: StoreOptions): Promise<boolean> {
    const raw = options.raw ?? false;
    return await this.writeSerializedEntry(key, this.serializeEntry(entry, { ...options, raw }), {
      ...options,
      raw,
    });
  }

  /** @internal */
  protected async writeSerializedEntry(
    key: string,
    payload: unknown,
    {
      raw = false,
      unlessExist = false,
      expiresIn = null,
      raceConditionTtl = null,
      pipeline = null,
    }: StoreOptions = {},
  ): Promise<boolean> {
    let ttl = expiresIn as number | null;
    if (raceConditionTtl != null && ttl != null && ttl > 0 && !raw) {
      ttl += 5 * 60;
    }

    const modifiers: { nx?: boolean; px?: number } = {};
    if (unlessExist || ttl != null) {
      modifiers.nx = unlessExist as boolean;
      if (ttl != null) modifiers.px = Math.ceil(1000 * Number(ttl));
    }

    if (pipeline) {
      (pipeline as PipelinedConnection).set(key, payload, modifiers);
      return true;
    } else {
      return (await this.failsafe("write_entry", { returning: null }, () =>
        _then(this.redis, async (c) => Boolean(await c.set(key, payload, modifiers))),
      )) as boolean;
    }
  }

  /** @internal */
  protected async deleteEntry(key: string, _options: StoreOptions): Promise<boolean> {
    return await this.failsafe("delete_entry", { returning: false }, () =>
      _then(this.redis, async (c) => (await c.unlink(key)) === 1),
    );
  }

  /** @internal */
  protected override async deleteMultiEntries(
    entries: string[],
    _options: StoreOptions,
  ): Promise<number> {
    if (entries.length === 0) return 0;

    return await this.failsafe("delete_multi_entries", { returning: 0 }, () =>
      _then(this.redis, (c) => c.unlink(...entries)),
    );
  }

  /** @internal */
  protected override async writeMultiEntries(
    entries: Hash<string | Uint8Array, Entry>,
    options: StoreOptions,
  ): Promise<Hash<string | Uint8Array, Entry>> {
    if (entries.size === 0) return entries;

    await this.failsafe("write_multi_entries", () =>
      this.pipelineEntries([...entries] as [string, Entry][], async (pipeline, shardedEntries) => {
        options = { ...options };
        options.pipeline = pipeline;
        for (const [key, entry] of shardedEntries) {
          await this.writeEntry(key, entry, options);
        }
      }),
    );
    return entries;
  }

  /** @internal */
  protected override deserializeEntry(
    payload: unknown,
    { raw = false }: StoreOptions = {},
  ): Entry | null {
    if (raw && payload != null) {
      return new Entry(payload);
    } else {
      // @inventedArm if — PERMANENT
      return super.deserializeEntry(typeof payload === "string" ? b(payload) : payload);
    }
  }

  /** @internal */
  protected override serializeEntry(entry: Entry, options: StoreOptions = {}): unknown {
    if (options.raw) {
      return String(entry.value);
    } else {
      return super.serializeEntry(entry, options);
    }
  }

  /** @internal */
  private serializeEntries(
    entries: Hash<string | Uint8Array, Entry>,
    options: StoreOptions = {},
  ): Map<string | Uint8Array, unknown> {
    return new Map([...entries].map(([key, entry]) => [key, this.serializeEntry(entry, options)]));
  }

  /** @internal */
  private async changeCounter(key: string, amount: number, options: StoreOptions): Promise<number> {
    return await _then(this.redis, async (c) => {
      if (c instanceof Distributed) c = c.nodeFor(key);
      const node = c;

      const expiresIn = options.expiresIn as number | null | undefined;

      let count: number;
      if (expiresIn) {
        if (await this.isSupportsExpireNx()) {
          [count] = (await node.pipelined((pipeline) => {
            pipeline.incrby(key, amount);
            pipeline.call("expire", key, Math.trunc(expiresIn), "NX");
          })) as [number];
        } else {
          let ttl: number;
          [count, ttl] = (await node.pipelined((pipeline) => {
            pipeline.incrby(key, amount);
            pipeline.ttl(key);
          })) as [number, number];
          if (ttl < 0) await node.expire(key, Math.trunc(expiresIn));
        }
      } else {
        count = await node.incrby(key, amount);
      }

      return count;
    });
  }

  /**
   * @internal
   * @missingRailsArgs pluck — PERMANENT
   */
  private async isSupportsExpireNx(): Promise<boolean> {
    if (this._supportsExpireNx !== undefined) return this._supportsExpireNx;
    const redisVersions = await _then(
      this.redis,
      async (c) =>
        pluck(
          wrap((await c.info("server")) as Record<string, unknown> | Record<string, unknown>[]),
          "redis_version",
        ) as string[],
    );
    return (this._supportsExpireNx = redisVersions.every((v) => {
      const version = new Gem.Version(v);
      const minimum = new Gem.Version("7.0.0");
      return rbCmpint(version.compare(minimum), version, minimum) >= 0;
    }));
  }

  /** @internal */
  private async failsafe<T, R = null>(
    method: string,
    ...args: [{ returning?: R }, () => T | Promise<T>] | [() => T | Promise<T>]
  ): Promise<T | R> {
    const block = args.pop() as () => T | Promise<T>;
    const { returning = null as R } = (args[0] ?? {}) as { returning?: R };
    try {
      return await block();
    } catch (error) {
      if (FAILSAFE_ERRORS.some((klass) => error instanceof klass)) {
        this._errorHandler?.({ method, exception: error, returning });
        return returning;
      }
      throw error;
    }
  }
}

const FAILSAFE_ERRORS: readonly (abstract new (...args: never[]) => Error)[] = Object.freeze([
  RedisGem.BaseError,
  ConnectionPool.Error,
  ConnectionPool.TimeoutError,
  TopLevel.RedisClient!.Error,
]);

ActiveSupport.Cache.RedisCacheStore = RedisCacheStore;
