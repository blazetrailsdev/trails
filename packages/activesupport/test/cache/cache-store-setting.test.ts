import { afterEach, describe, it, expect, vi } from "vitest";
import { Marshal } from "@blazetrails/ruby-compat/marshal";

const { Client } = vi.hoisted(() => ({ Client: vi.fn() }));
vi.mock("@blazetrails/dalli", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@blazetrails/dalli")>()),
  Client,
}));

import { lookupStore } from "../../lib/cache.js";
import { ArgumentError } from "../../lib/cache/store.js";
import { MemoryStore } from "../../lib/cache/memory-store.js";
import { FileStore } from "../../lib/cache/file-store.js";
import { MemCacheStore } from "../../lib/cache/mem-cache-store.js";
import { RedisCacheStore } from "../../lib/cache/redis-cache-store.js";
import { OrderedOptions } from "../../lib/ordered-options.js";

describe("CacheStoreSettingTest", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Client.mockClear();
  });

  it("memory store gets created if no arguments passed to lookup store method", () => {
    const store = lookupStore();
    expect(store).toBeInstanceOf(MemoryStore);
  });

  it("memory store", () => {
    const store = lookupStore(":memory_store");
    expect(store).toBeInstanceOf(MemoryStore);
  });

  it("file fragment cache store", () => {
    const store = lookupStore(":file_store", "/path/to/cache/directory");
    expect(store).toBeInstanceOf(FileStore);
    expect((store as FileStore).cachePath).toBe("/path/to/cache/directory");
  });

  it("file store requires a path", () => {
    expect(() => {
      lookupStore(":file_store");
    }).toThrow(ArgumentError);
  });

  it("mem cache fragment cache store", () => {
    const store = lookupStore(":mem_cache_store", "localhost", { pool: false });
    expect(store).toBeInstanceOf(MemCacheStore);
    expect(Client).toHaveBeenCalledWith(["localhost"], { compress: false, serializer: Marshal });
  });

  it("mem cache fragment cache store with not dalli client", () => {
    const memcache = {};
    expect(() => {
      lookupStore(":mem_cache_store", memcache, { pool: false });
    }).toThrow(ArgumentError);
    expect(Client).not.toHaveBeenCalled();
  });

  it("mem cache fragment cache store with multiple servers", () => {
    const store = lookupStore(":mem_cache_store", "localhost", "192.168.1.1", { pool: false });
    expect(store).toBeInstanceOf(MemCacheStore);
    expect(Client).toHaveBeenCalledWith(["localhost", "192.168.1.1"], {
      compress: false,
      serializer: Marshal,
    });
  });

  it("mem cache fragment cache store with options", () => {
    const store = lookupStore(":mem_cache_store", "localhost", "192.168.1.1", {
      namespace: "foo",
      timeout: 10,
      pool: false,
    });
    expect(store).toBeInstanceOf(MemCacheStore);
    expect(Client).toHaveBeenCalledWith(["localhost", "192.168.1.1"], {
      timeout: 10,
      compress: false,
      serializer: Marshal,
    });
    expect((store as MemCacheStore).options.namespace).toBe("foo");
  });

  it("object assigned fragment cache store", () => {
    const store = lookupStore(new FileStore("/path/to/cache/directory"));
    expect(store).toBeInstanceOf(FileStore);
    expect((store as FileStore).cachePath).toBe("/path/to/cache/directory");
  });

  it("redis cache store with single array object", () => {
    const cacheStore = [":redis_cache_store", { namespace: "foo" }];

    const store = lookupStore(cacheStore);
    expect(store).toBeInstanceOf(RedisCacheStore);
    expect((store as RedisCacheStore).options.namespace).toBe("foo");
  });

  it("redis cache store with ordered options", () => {
    const options = new OrderedOptions();
    options.update({ namespace: "foo" });

    const store = lookupStore(":redis_cache_store", options);
    expect(store).toBeInstanceOf(RedisCacheStore);
    expect((store as RedisCacheStore).options.namespace).toBe("foo");
  });
});
