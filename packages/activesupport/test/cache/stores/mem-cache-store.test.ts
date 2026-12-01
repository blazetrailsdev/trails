import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pool } from "generic-pool";
import { Client } from "memjs";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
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

const MEMCACHE_UP = await new Promise<boolean>((resolve) => {
  const probe = Client.create(MEMCACHE_SERVERS, { retries: 0, timeout: 0.5, logger });
  probe.stats((err) => {
    probe.close();
    resolve(err == null);
  });
});

type Private = {
  _data: Client | Pool<Client>;
  normalizeKey(key: unknown, options?: StoreOptions): Promise<string>;
  readMultiEntries(names: unknown[], options?: StoreOptions): Promise<Map<unknown, unknown>>;
};

function client(cache: MemCacheStore): Client {
  return (cache as unknown as Private)._data as Client;
}

function servers(cache: MemCacheStore): string[] {
  return client(cache).servers.map((server) => `${server.host}:${server.port}`);
}

describe.skipIf(!MEMCACHE_UP)("MemCacheStoreTest", () => {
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
  const host = { lookupStore: (options?: StoreOptions) => lookupStore(options ?? {}) };

  beforeEach(() => {
    namespace = `test-${SecureRandom.hex()}`;
    cache = lookupStore({ expiresIn: 60 });
  });

  afterEach(async () => {
    await cache.clear();
    for (const store of stores) {
      const data = (store as unknown as Private)._data;
      if (data instanceof Client) data.close();
      else await data.drain().then(() => data.clear());
    }
    stores = [];
  });

  cacheStoreBehavior(host);
  cacheStoreVersionBehavior(host);
  cacheStoreCoderBehavior(host);
  cacheStoreCompressionBehavior(host);
  cacheStoreSerializerBehavior(host);
  cacheStoreFormatVersionBehavior(host);
  localCacheBehavior(host);
  cacheIncrementDecrementBehavior(host);
  cacheInstrumentationBehavior({ ...host, storeName: rbModName(MemCacheStore)! });
  cacheLoggingBehavior({
    ...host,
    keyPattern: (key, { namespace: ns = namespace } = {}) =>
      new RegExp(`${regexpEscape(ns ?? "")}${ns != null ? ":" : ""}${regexpEscape(key)}`),
  });
  encodedKeyCacheBehavior(host);
  connectionPoolBehavior();
  failureSafetyBehavior();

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
    expect(await (cache as unknown as Private).normalizeKey(shortKey, { namespace: null })).toEqual(
      shortKey,
    );
  });

  it("long key normalization", async () => {
    const longKey = "b".repeat(251);
    const normalizedKey = await (cache as unknown as Private).normalizeKey(longKey, {
      namespace: null,
    });
    expect(normalizedKey.length).toEqual(250);
    expect(normalizedKey).toMatch(/^b+:hash:/);
  });

  it("namespaced key normalization", async () => {
    const shortKey = "a".repeat(250);
    const normalizedKey = await (cache as unknown as Private).normalizeKey(shortKey, {
      namespace: "ns",
    });
    expect(normalizedKey.length).toEqual(250);
    expect(normalizedKey).toMatch(/^ns:a+:hash:/);
  });

  it("multibyte string key normalization", async () => {
    const multibyteKey = "c".repeat(100) + String.fromCodePoint(0x01f60f) + "c".repeat(149);
    expect([...multibyteKey].length).toEqual(250);
    expect(new TextEncoder().encode(multibyteKey).length).toEqual(253);
    const normalizedKey = await (cache as unknown as Private).normalizeKey(multibyteKey, {
      namespace: null,
    });
    expect(new TextEncoder().encode(normalizedKey).length).toEqual(250);
    expect(normalizedKey).toMatch(/^c{100}%F0%9F%98%8Fc+:hash:[\x20-\x7E]+$/);
  });

  it("whole key digest on normalization", async () => {
    const keyOne = "d".repeat(1000) + "a";
    const keyTwo = "d".repeat(1000) + "b";
    const normalizedOne = await (cache as unknown as Private).normalizeKey(keyOne, {
      namespace: null,
    });
    const normalizedTwo = await (cache as unknown as Private).normalizeKey(keyTwo, {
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

  it.skip("raw read entry compression");
  it.skip("raw values with marshal");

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

  it.skip("write expires at");

  it("write with unless exist", async () => {
    expect(await cache.write("foo", 1)).toEqual(true);
    expect(await cache.write("foo", 1, { unlessExist: true })).toEqual(false);
  });

  it("increment expires in", async () => {
    const cache = lookupStore({ raw: true, namespace: null });
    const incr = vi.spyOn(client(cache), "increment");
    await cache.increment("foo", 1, { expiresIn: 60 });
    expect(incr).toHaveBeenCalledWith("foo", 1, { expires: 60, initial: 1 });
  });

  it("decrement unset key", async () => {
    expect(await cache.decrement("foo")).toEqual(0);
    expect(await cache.read("foo", { raw: true })).toEqual("0");
  });

  it("decrement expires in", async () => {
    const cache = lookupStore({ raw: true, namespace: null });
    const decr = vi.spyOn(client(cache), "decrement");
    await cache.decrement("foo", 1, { expiresIn: 60 });
    expect(decr).toHaveBeenCalledWith("foo", 1, { expires: 60, initial: 0 });
  });

  it("dalli cache nils", async () => {
    const cache = lookupStore({ cacheNils: false });
    await cache.fetch("nil_foo", () => null);
    expect(await cache.fetch("nil_foo", () => "bar")).toEqual("bar");

    const cache1 = lookupStore({ cacheNils: true });
    await cache1.fetch("not_nil_foo", () => null);
    expect(await cache.fetch("not_nil_foo", () => "bar")).toBeNull();
  });

  it.skip("local cache raw values with marshal");
  it.skip("read should return a different object id each time it is called");
  it.skip("no compress when below threshold");
  it.skip("no multiple compress");

  it("unless exist expires when configured", async () => {
    const cache = lookupStore({ namespace: null });
    const add = vi.spyOn(client(cache), "add");
    await cache.write("foo", "bar", { expiresIn: 1, unlessExist: true });
    expect(add).toHaveBeenCalledWith("foo", expect.anything(), { expires: 1 });
  });

  it("forwards string addresses if present", () => {
    const expectedAddresses = ["first:11211", "second:11211"];
    const cache = lookupStore(["first", "second"], {});

    expect(servers(cache)).toEqual(expectedAddresses);
  });

  it.skip("falls back to localhost if no address provided and memcache servers undefined");
  it.skip("falls back to localhost if address provided as nil");
  it.skip("falls back to localhost if no address provided and memcache servers defined");

  it("can load raw values from dalli store", async () => {
    const key = "test-with-value-the-way-the-dalli-store-did";

    await client(cache).set(await (cache as unknown as Private).normalizeKey(key), "value", {
      expires: 0,
    });
    expect(await cache.read(key)).toBeNull();
    expect(await cache.fetch(key, () => "value")).toEqual("value");
  });

  it.skip("can load raw falsey values from dalli store");

  it("can load raw values from dalli store with local cache", async () => {
    const key = "test-with-value-the-way-the-dalli-store-did-with-local-cache";

    await client(cache).set(await (cache as unknown as Private).normalizeKey(key), "value", {
      expires: 0,
    });
    await cache.withLocalCache(async () => {
      expect(await cache.read(key)).toBeNull();
      expect(await cache.fetch(key, () => "value")).toEqual("value");
    });
  });

  it.skip("can load raw falsey values from dalli store with local cache");
  it.skip("can read multi entries raw values from dalli store");

  it("falls back to default value when client raises dalli error", async () => {
    const cache = lookupStore();
    vi.spyOn(client(cache), "get").mockRejectedValue(new Error("test error"));
    expect(await cache.readMulti("key1", "key2")).toEqual(new Map());
  });

  it("pool options work", () => {
    const cache = cacheLookupStore(":mem_cache_store", {
      pool: { size: 2, timeout: 1 },
    }) as MemCacheStore;
    stores.push(cache);
    const pool = (cache as unknown as Private)._data as unknown as {
      max: number;
      _config: { acquireTimeoutMillis: number };
    };
    expect(pool).toBeInstanceOf(Pool);
    expect(pool.max).toEqual(2);
    expect(pool._config.acquireTimeoutMillis / 1000).toEqual(1);
  });

  it("connection pooling by default", () => {
    const cache = cacheLookupStore(":mem_cache_store") as MemCacheStore;
    stores.push(cache);
    const pool = (cache as unknown as Private)._data as unknown as {
      max: number;
      _config: { acquireTimeoutMillis: number };
    };
    expect(pool).toBeInstanceOf(Pool);
    expect(pool.max).toEqual(5);
    expect(pool._config.acquireTimeoutMillis / 1000).toEqual(5);
  });
});
