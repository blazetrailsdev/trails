import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectionPool } from "@blazetrails/connection-pool";
import { Time as RubyTime } from "@blazetrails/date";
import { Client, DalliError } from "@blazetrails/dalli";
import { Base } from "@blazetrails/dalli/protocol/base";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { minutes } from "../../../lib/duration.js";
import { Entry } from "../../../lib/cache/entry.js";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { getEnv } from "../../../lib/environment.js";
import { lookupStore as cacheLookupStore } from "../../../lib/cache.js";
import { MemCacheStore } from "../../../lib/cache/mem-cache-store.js";
import type { StoreOptions } from "../../../lib/cache/store.js";
import { cacheStoreBehavior } from "../behaviors/cache-store-behavior.js";
import { cacheStoreVersionBehavior } from "../behaviors/cache-store-version-behavior.js";
import { cacheStoreCoderBehavior } from "../behaviors/cache-store-coder-behavior.js";
import { cacheStoreCompressionBehavior } from "../behaviors/cache-store-compression-behavior.js";
import { cacheStoreFormatVersionBehavior } from "../behaviors/cache-store-format-version-behavior.js";
import { cacheStoreSerializerBehavior } from "../behaviors/cache-store-serializer-behavior.js";
import { localCacheBehavior } from "../behaviors/local-cache-behavior.js";
import { cacheIncrementDecrementBehavior } from "../behaviors/cache-increment-decrement-behavior.js";
import { cacheInstrumentationBehavior } from "../behaviors/cache-instrumentation-behavior.js";
import { cacheLoggingBehavior } from "../behaviors/cache-logging-behavior.js";
import { encodedKeyCacheBehavior } from "../behaviors/encoded-key-cache-behavior.js";
import { connectionPoolBehavior } from "../behaviors/connection-pool-behavior.js";
import { failureSafetyBehavior } from "../behaviors/failure-safety-behavior.js";

const MEMCACHE_SERVERS = getEnv("MEMCACHE_SERVERS") ?? "localhost:11211";
const logger = { log() {} };

type PoolPrivate = { size: number; _timeout: unknown };
type Private = {
  _data: Client | ConnectionPool<Client>;
  normalizeKey(key: unknown, options?: StoreOptions): Promise<string>;
  readMultiEntries(names: unknown[], options?: StoreOptions): Promise<Map<unknown, unknown>>;
};

function client(cache: MemCacheStore): Client {
  return (cache as unknown as Private)._data as Client;
}

function withMemcacheServersEnvironmentVariable(value: string | null, block: () => void) {
  const originalValue = process.env.MEMCACHE_SERVERS;
  if (value == null) delete process.env.MEMCACHE_SERVERS;
  else process.env.MEMCACHE_SERVERS = value;
  try {
    block();
  } finally {
    if (originalValue === undefined) delete process.env.MEMCACHE_SERVERS;
    else process.env.MEMCACHE_SERVERS = originalValue;
  }
}

function servers(cache: MemCacheStore): string[] {
  return (client(cache) as unknown as { _normalizedServers: string[] })._normalizedServers;
}

const testsWithOneSecondEntries = [
  "coder is used during handle expired entry when expired",
  "ttl isnt updated",
];

async function memcachedClockTick(cache: MemCacheStore): Promise<void> {
  const time = async () => Object.values(await client(cache).stats())[0]?.time;
  const start = await time();
  while (start !== undefined && (await time()) === start) await sleep(5);
}

describe("MemCacheStoreTest", () => {
  let namespace: string;
  let cache: MemCacheStore;
  let stores: MemCacheStore[] = [];

  const lookupStore = (...args: unknown[]): MemCacheStore => {
    const options = (
      typeof args.at(-1) === "object" && args.at(-1) !== null ? args.pop() : {}
    ) as StoreOptions;
    const addresses = args.length > 0 ? args : [MEMCACHE_SERVERS];
    const store = cacheLookupStore(":mem_cache_store", ...addresses, {
      namespace,
      pool: false,
      logger,
      ...options,
    }) as MemCacheStore;
    stores.push(store);
    return store;
  };
  const normalizeKey = (key: unknown, options?: StoreOptions): Promise<string> =>
    (cache as unknown as Private).normalizeKey(key, options);
  const host = { lookupStore: (options?: StoreOptions) => lookupStore(options ?? {}) };

  beforeEach(async ({ task }) => {
    namespace = `test-${SecureRandom.hex()}`;
    cache = lookupStore({ expiresIn: 60 });
    if (testsWithOneSecondEntries.includes(task.name)) await memcachedClockTick(cache);
  });

  afterEach(async () => {
    await cache.clear();
    for (const store of stores) {
      const data = (store as unknown as Private)._data;
      if (data instanceof Client) await data.close();
      else await data.shutdown(async (c) => await c.close());
    }
    stores = [];
  });

  cacheStoreBehavior(host);
  cacheStoreVersionBehavior(host);
  cacheStoreCoderBehavior(host);
  cacheStoreCompressionBehavior(host);
  cacheStoreSerializerBehavior(host);
  cacheStoreFormatVersionBehavior(host);
  localCacheBehavior({ ...host, overriddenTests: ["clear also clears local cache"] });
  cacheIncrementDecrementBehavior(host);
  cacheInstrumentationBehavior({ ...host, storeName: rbModName(MemCacheStore)! });
  cacheLoggingBehavior({
    ...host,
    keyPattern: (key, { namespace: ns = namespace } = {}) =>
      new RegExp(`${regexpEscape(ns ?? "")}${ns != null ? ":" : ""}${regexpEscape(key)}`),
  });
  encodedKeyCacheBehavior(host);
  connectionPoolBehavior({
    store: [":mem_cache_store", MEMCACHE_SERVERS],
    emulatingLatency: async (block) => {
      const get = Client.prototype.get;
      vi.spyOn(Client.prototype, "get").mockImplementation(async function (
        this: Client,
        ...args: Parameters<Client["get"]>
      ) {
        if (/latency/.test(String(args[0]))) await new Promise((r) => setTimeout(r, 200));
        return get.apply(this, args);
      });
      try {
        await block();
      } finally {
        vi.restoreAllMocks();
      }
    },
  });
  failureSafetyBehavior({
    ...host,
    emulatingUnavailability: async (block) => {
      vi.spyOn(Base.prototype, "isAlive").mockResolvedValue(false);
      vi.spyOn(
        Base.prototype as unknown as { ensureConnectedBang(): Promise<boolean> },
        "ensureConnectedBang",
      ).mockResolvedValue(false);
      try {
        return await block(lookupStore());
      } finally {
        vi.restoreAllMocks();
      }
    },
  });

  it("validate pool arguments", () => {
    expect(() => new MemCacheStore({ pool: { size: [] } })).toThrow(TypeError);

    expect(() => new MemCacheStore({ pool: { timeout: [] } })).toThrow(TypeError);

    stores.push(new MemCacheStore({ pool: { size: "12", timeout: "1.5" } }));
  });

  it("instantiating the store doesn't connect to Memcache", () => {
    stores.push(new MemCacheStore("localhost:1", { pool: false }));
  });

  it("short key normalization", async () => {
    const shortKey = "a".repeat(250);
    expect(await normalizeKey(shortKey, { namespace: null })).toEqual(shortKey);
  });

  it("long key normalization", async () => {
    const longKey = "b".repeat(251);
    const normalizedKey = await normalizeKey(longKey, {
      namespace: null,
    });
    expect(normalizedKey.length).toEqual(250);
    expect(normalizedKey).toMatch(/^b+:hash:/);
  });

  it("namespaced key normalization", async () => {
    const shortKey = "a".repeat(250);
    const normalizedKey = await normalizeKey(shortKey, {
      namespace: "ns",
    });
    expect(normalizedKey.length).toEqual(250);
    expect(normalizedKey).toMatch(/^ns:a+:hash:/);
  });

  it("multibyte string key normalization", async () => {
    const multibyteKey = "c".repeat(100) + String.fromCodePoint(0x01f60f) + "c".repeat(149);
    expect([...multibyteKey].length).toEqual(250);
    expect(new TextEncoder().encode(multibyteKey).length).toEqual(253);
    const normalizedKey = await normalizeKey(multibyteKey, {
      namespace: null,
    });
    expect(new TextEncoder().encode(normalizedKey).length).toEqual(250);
    expect(normalizedKey).toMatch(/^c{100}%F0%9F%98%8Fc+:hash:[\x20-\x7E]+$/);
  });

  it("whole key digest on normalization", async () => {
    const keyOne = "d".repeat(1000) + "a";
    const keyTwo = "d".repeat(1000) + "b";
    const normalizedOne = await normalizeKey(keyOne, {
      namespace: null,
    });
    const normalizedTwo = await normalizeKey(keyTwo, {
      namespace: null,
    });

    expect(new TextEncoder().encode(normalizedOne).length).toEqual(250);
    expect(new TextEncoder().encode(normalizedTwo).length).toEqual(250);
    expect(normalizedOne).not.toEqual(normalizedTwo);
  });

  it("raw values", async () => {
    const cache = lookupStore({ raw: true });
    await cache.write("foo", 2);
    expect(await cache.read("foo")).toEqual("2");
  });

  it("raw read entry compression", async () => {
    const cache = lookupStore({ raw: true });
    await cache.write("foo", 2);

    const compressed = vi.spyOn(Entry.prototype, "compressed");
    await cache.read("foo");
    expect(compressed).not.toHaveBeenCalled();
  });

  // PERMANENT-SKIP: docs/porting/strings.md, "A String has no encoding tag either" — a raw read cannot tell Marshal bytes from text.
  it.skip("raw values with marshal");

  it("clear also clears local cache", async () => {
    const key = crypto.randomUUID();
    const cache = lookupStore({ raw: true });
    let stubCalled = false;

    vi.spyOn(client(cache), "flushAll").mockImplementation(async () => {
      stubCalled = true;
      return client(cache).delete(`${namespace}:${key}`) as never;
    });
    await cache.withLocalCache(async () => {
      await cache.write(key, SecureRandom.alphanumeric());
      await cache.clear();
      expect(await cache.read(key)).toBeNull();
    });
    expect(await cache.read(key)).toBeNull();
    vi.restoreAllMocks();
    expect(stubCalled).toBeTruthy();
  });

  it("local cache raw values", async () => {
    const cache = lookupStore({ raw: true });
    await cache.withLocalCache(async () => {
      await cache.write("foo", 2);
      expect(await cache.read("foo")).toEqual("2");
    });
  });

  it("increment unset key", async () => {
    expect(await cache.increment("foo")).toEqual(1);
    expect(await cache.read("foo", { raw: true })).toEqual("1");
  });

  it("write expires at", async () => {
    const cache = lookupStore({ raw: true, namespace: null });
    const set = vi.spyOn(client(cache), "set");
    const now = vi.spyOn(RubyTime, "now").mockReturnValue(RubyTime.now());
    await cache.write("key_with_expires_at", "bar", { expiresAt: minutes(30).fromNow() });
    now.mockRestore();
    expect(set).toHaveBeenCalledWith(
      "key_with_expires_at",
      "bar",
      30 * 60,
      expect.objectContaining({ namespace: null, pool: false, raw: true, expiresIn: 1800 }),
    );
  });

  it("write with unless exist", async () => {
    expect(await cache.write("foo", 1)).toEqual(true);
    expect(await cache.write("foo", 1, { unlessExist: true })).toEqual(false);
  });

  it("increment expires in", async () => {
    const cache = lookupStore({ raw: true, namespace: null });
    const incr = vi.spyOn(client(cache), "incr");
    await cache.increment("foo", 1, { expiresIn: 60 });
    expect(incr).toHaveBeenCalledWith("foo", 1, 60, 1);
  });

  it("decrement unset key", async () => {
    expect(await cache.decrement("foo")).toEqual(0);
    expect(await cache.read("foo", { raw: true })).toEqual("0");
  });

  it("decrement expires in", async () => {
    const cache = lookupStore({ raw: true, namespace: null });
    const decr = vi.spyOn(client(cache), "decr");
    await cache.decrement("foo", 1, { expiresIn: 60 });
    expect(decr).toHaveBeenCalledWith("foo", 1, 60, 0);
  });

  it("dalli cache nils", async () => {
    const cache = lookupStore({ cacheNils: false });
    await cache.fetch("nil_foo", () => null);
    expect(await cache.fetch("nil_foo", () => "bar")).toEqual("bar");

    const cache1 = lookupStore({ cacheNils: true });
    await cache1.fetch("not_nil_foo", () => null);
    expect(await cache.fetch("not_nil_foo", () => "bar")).toBeNull();
  });

  // PERMANENT-SKIP: docs/porting/strings.md, "A String has no encoding tag either" — a raw read cannot tell Marshal bytes from text.
  it.skip("local cache raw values with marshal");
  it.skip("read should return a different object id each time it is called", () => {
    // PERMANENT-SKIP: docs/porting/strings.md, "Ruby Strings are JS string primitives (no mutable String carrier)".
  });
  it("no compress when below threshold", async () => {
    const compressor = { deflate: vi.fn(Zlib.deflate), inflate: Zlib.inflate };
    const cache = lookupStore({
      compress: true,
      compressThreshold: 10 * 1024,
      compressor,
      serializer: ":marshal_7_1",
    });
    await cache.write("foo", SecureRandom.alphanumeric(2 * 1024));
    expect(compressor.deflate).toHaveBeenCalledTimes(0);
  });

  it("no multiple compress", async () => {
    const compressor = { deflate: vi.fn(Zlib.deflate), inflate: Zlib.inflate };
    const cache = lookupStore({ compress: true, compressor, serializer: ":marshal_7_1" });
    await cache.write("foo", SecureRandom.alphanumeric(100 * 1024));
    expect(compressor.deflate).toHaveBeenCalledTimes(1);
  });

  it("unless exist expires when configured", async () => {
    const cache = lookupStore({ namespace: null });
    const add = vi.spyOn(client(cache), "add");
    await cache.write("foo", "bar", { expiresIn: 1, unlessExist: true });
    expect(add).toHaveBeenCalledWith(
      "foo",
      expect.anything(),
      1,
      expect.objectContaining({ namespace: null, pool: false, expiresIn: 1, unlessExist: true }),
    );
  });

  it("forwards string addresses if present", () => {
    const expectedAddresses = ["first", "second"];
    const cache = lookupStore(expectedAddresses, {});

    expect(servers(cache)).toEqual(expectedAddresses);
  });

  it("falls back to localhost if no address provided and memcache servers undefined", () => {
    withMemcacheServersEnvironmentVariable(null, () => {
      const cache = cacheLookupStore(":mem_cache_store", { pool: false }) as MemCacheStore;
      stores.push(cache);

      expect(servers(cache)).toEqual(["127.0.0.1:11211"]);
    });
  });

  it("falls back to localhost if address provided as nil", () => {
    withMemcacheServersEnvironmentVariable(null, () => {
      const cache = lookupStore(null, {});

      expect(servers(cache)).toEqual(["127.0.0.1:11211"]);
    });
  });

  it("falls back to localhost if no address provided and memcache servers defined", () => {
    withMemcacheServersEnvironmentVariable("custom_host", () => {
      const cache = cacheLookupStore(":mem_cache_store", { pool: false }) as MemCacheStore;
      stores.push(cache);

      expect(servers(cache)).toEqual(["custom_host"]);
    });
  });

  it("can load raw values from dalli store", async () => {
    const key = "test-with-value-the-way-the-dalli-store-did";

    await client(cache).with(async (c) =>
      c.set(await normalizeKey(key), "value", 0, { compress: false }),
    );
    expect(await cache.read(key)).toBeNull();
    expect(await cache.fetch(key, () => "value")).toEqual("value");
  });

  it("can load raw falsey values from dalli store", async () => {
    const key = "test-with-false-value-the-way-the-dalli-store-did";

    await client(cache).with(async (c) =>
      c.set(await normalizeKey(key), false, 0, { compress: false }),
    );
    expect(await cache.read(key)).toBeNull();
    expect(await cache.fetch(key, () => false)).toEqual(false);
  });

  it("can load raw values from dalli store with local cache", async () => {
    const key = "test-with-value-the-way-the-dalli-store-did-with-local-cache";

    await client(cache).with(async (c) =>
      c.set(await normalizeKey(key), "value", 0, { compress: false }),
    );
    await cache.withLocalCache(async () => {
      expect(await cache.read(key)).toBeNull();
      expect(await cache.fetch(key, () => "value")).toEqual("value");
    });
  });

  it("can load raw falsey values from dalli store with local cache", async () => {
    const key = "test-with-false-value-the-way-the-dalli-store-did-with-local-cache";

    await client(cache).with(async (c) =>
      c.set(await normalizeKey(key), false, 0, { compress: false }),
    );
    await cache.withLocalCache(async () => {
      expect(await cache.read(key)).toBeNull();
      expect(await cache.fetch(key, () => false)).toEqual(false);
    });
  });

  it("can read multi entries raw values from dalli store", async () => {
    const key = "test-with-nil-value-the-way-the-dalli-store-did";

    await client(cache).with(async (c) =>
      c.set(await normalizeKey(key), null, 0, { compress: false }),
    );
    expect(await (cache as unknown as Private).readMultiEntries([key], {})).toEqual(new Map());
  });

  it("falls back to default value when client raises dalli error", async () => {
    const cache = lookupStore();
    vi.spyOn(client(cache), "getMulti").mockRejectedValue(new DalliError("test error"));
    expect(await cache.readMulti("key1", "key2")).toEqual(new Map());
  });

  it("falls back to default value when client raises connection pool timeout error", async () => {
    const cache = lookupStore();
    vi.spyOn(client(cache), "getMulti").mockRejectedValue(
      new ConnectionPool.TimeoutError("test error"),
    );
    expect(await cache.readMulti("key1", "key2")).toEqual(new Map());
  });

  it("falls back to default value when client raises connection pool error", async () => {
    const cache = lookupStore();
    vi.spyOn(client(cache), "getMulti").mockRejectedValue(new ConnectionPool.Error("test error"));
    expect(await cache.readMulti("key1", "key2")).toEqual(new Map());
  });

  it("pool options work", () => {
    const cache = cacheLookupStore(":mem_cache_store", {
      pool: { size: 2, timeout: 1 },
    }) as MemCacheStore;
    stores.push(cache);
    const pool = (cache as unknown as Private)._data as unknown as PoolPrivate;
    expect(pool).toBeInstanceOf(ConnectionPool);
    expect(pool.size).toEqual(2);
    expect(pool._timeout).toEqual(1);
  });

  it("connection pooling by default", () => {
    const cache = cacheLookupStore(":mem_cache_store") as MemCacheStore;
    stores.push(cache);
    const pool = (cache as unknown as Private)._data as unknown as PoolPrivate;
    expect(pool).toBeInstanceOf(ConnectionPool);
    expect(pool.size).toEqual(5);
    expect(pool._timeout).toEqual(5);
  });
});
