import { describe, expect, it } from "vitest";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { UncaughtThrowError, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { LocalCache } from "../../lib/cache/strategy/local-cache.js";
import { Middleware } from "../../lib/cache/strategy/local-cache-middleware.js";
import { assert, assertNil, assertSame } from "../../lib/testing/assertions.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
interface Cache extends Pick<
  Included<typeof LocalCache>,
  "newLocalCache" | "unsetLocalCache" | "localCache"
> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class Cache {
  static {
    include(this, LocalCache);
  }
}

describe("MiddlewareTest", () => {
  it("local cache cleared on close", async () => {
    const cache = new Cache();
    assertNil(cache.localCache());
    const middleware = new Middleware("<3", cache).new((_env) => {
      assert(cache.localCache(), "should have a cache");
      return [200, {}, []];
    });
    const [, , rackBody] = await middleware.call({});
    const body = rackBody as unknown as { each(fn: () => void): void; close(): void };
    assert(cache.localCache(), "should still have a cache");
    body.each(() => {});
    assert(cache.localCache(), "should still have a cache");
    body.close();
    assertNil(cache.localCache());
  });

  it("local cache cleared and response should be present on invalid parameters error", async () => {
    const cache = new Cache();
    assertNil(cache.localCache());
    const middleware = new Middleware("<3", cache).new((_env) => {
      assert(cache.localCache(), "should have a cache");
      throw new (constGet(Object, "Rack::Utils::InvalidParameterError") as new () => Error)();
    });
    const response = await middleware.call({});
    expect(response).toBeTruthy();
    assertNil(cache.localCache());
  });

  it("local cache cleared on exception", async () => {
    const cache = new Cache();
    assertNil(cache.localCache());
    const middleware = new Middleware("<3", cache).new((_env) => {
      assert(cache.localCache(), "should have a cache");
      throw new RuntimeError();
    });
    await expect(middleware.call({})).rejects.toThrow(RuntimeError);
    assertNil(cache.localCache());
  });

  it("local cache cleared on throw", async () => {
    const cache = new Cache();
    assertNil(cache.localCache());
    const middleware = new Middleware("<3", cache).new((_env) => {
      assert(cache.localCache(), "should have a cache");
      kernelThrow(":warden");
    });
    await expect(middleware.call({})).rejects.toThrow(UncaughtThrowError);
    assertNil(cache.localCache());
  });

  it("local cache middlewre can reassign cache", () => {
    const cache = new Cache();
    const newCache = new Cache();
    const middleware = new Middleware("<3", cache).new((_env) => {
      assert(cache.localCache(), "should have a cache");
      kernelThrow(":warden");
    });
    middleware.cache = newCache;

    assertSame(newCache, middleware.cache);
  });
});
