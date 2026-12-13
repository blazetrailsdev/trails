import { ConnectionPool } from "@blazetrails/connection-pool";
import { Client } from "@blazetrails/dalli";
import { ZeroDivisionError } from "@blazetrails/ruby-compat";
import { describe, expect, it, vi } from "vitest";

import { Attack, BaseProxy, Cache, DalliProxy, IncompatibleStoreError } from "../lib/index.js";
import "./spec-helper.js";

describe("Rack::Attack::Cache", () => {
  it("reset! with no store raises IncompatibleStoreError naming NilClass", async () => {
    await (await Attack.cache()).setStore(null);

    await expect(Attack.resetBang()).rejects.toThrow(IncompatibleStoreError);
    await expect(Attack.resetBang()).rejects.toThrow(
      "Configured store NilClass doesn't respond to #delete_matched method",
    );
  });

  it("retries Cache.new after a failed first read", async () => {
    const lookup = vi.spyOn(BaseProxy, "lookup").mockRejectedValueOnce(new Error("boom"));

    await expect(Attack.cache()).rejects.toThrow("boom");
    lookup.mockRestore();

    expect(await Attack.cache()).toBeInstanceOf(Cache);
  });

  it("count with a zero period raises ZeroDivisionError", async () => {
    await expect((await Attack.cache()).count("key", 0)).rejects.toThrow(ZeroDivisionError);
  });

  it("wraps a dalli client set before the dalli entry was awaited", async () => {
    const Dalli = DalliProxy._Dalli;
    DalliProxy._Dalli = undefined;
    try {
      const cache = await Attack.cache();
      await cache.setStore(new Client("127.0.0.1:1"));

      expect(cache.store).toBeInstanceOf(DalliProxy);
    } finally {
      DalliProxy._Dalli = Dalli;
    }
  });

  it("wraps a ConnectionPool of dalli clients and delegates with to the pool", async () => {
    const pool = new ConnectionPool({ size: 1 }, () => new Client("127.0.0.1:1"));
    const cache = await Attack.cache();

    expect(await cache.setStore(pool)).toBeUndefined();
    expect(pool.idle()).toBe(1);

    expect(cache.store).toBeInstanceOf(DalliProxy);
    expect(await (async () => cache.store)()).toBe(cache.store);
    const checkedOut = await (cache.store as DalliProxy).with((client) => [
      client instanceof Client,
      pool.available(),
    ]);
    expect(checkedOut).toEqual([true, 0]);
    expect(pool.available()).toBe(1);
  });

  it("does not wrap a ConnectionPool of other clients", async () => {
    const pool = new ConnectionPool(() => ({}));
    const cache = await Attack.cache();

    expect(await DalliProxy.isHandle(pool)).toBe(false);
    expect(await cache.setStore(pool)).toBeUndefined();
    expect(cache.store === (pool as object)).toBe(true);
  });

  it("builds one cache for concurrent first readers", async () => {
    const [first, second] = await Promise.all([Attack.cache(), Attack.cache()]);

    expect(first).toBe(second);
  });
});
