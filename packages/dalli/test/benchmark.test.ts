import { beforeEach, describe, expect, it } from "vitest";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import type { Client } from "../lib/client.js";
import { isMemcachedConfigured, twoServerClient } from "./helper.js";

describe.skipIf(!isMemcachedConfigured)("performance", () => {
  const value: unknown[] = [];
  const marshalled = Marshal.dump(value);
  const raw = { raw: true };
  const key1 = "Short";
  const key2 = "Sym1-2-3::45".repeat(8);
  const key3 = "Long".repeat(40);
  const key4 = "Medium".repeat(8);
  const key5 = "Medium2".repeat(8);
  const key6 = "Long3".repeat(40);
  const keys = [key1, key2, key3];
  let m: Client;

  beforeEach(() => {
    m = twoServerClient();
  });

  it("runs benchmarks", { timeout: 120_000 }, async () => {
    const n = 2500;
    const report = async (label: string, block: () => Promise<unknown>, times = n) => {
      m = twoServerClient();
      const start = performance.now();
      for (let i = 0; i < times; i++) await block();
      console.log(`${label.padEnd(37)}${(performance.now() - start).toFixed(0)}ms`);
    };
    const each = async (block: (key: string) => Promise<unknown>, list = [...keys, ...keys]) => {
      for (const key of list) await block(key);
    };

    await report("set:plain:dalli", () => each((k) => m.set(k, marshalled, 0, raw)));
    await report(
      "setq:plain:dalli",
      () =>
        m.multi(async () => {
          for (let i = 0; i < n; i++) await each((k) => m.set(k, marshalled, 0, raw));
        }),
      1,
    );
    await report("set:ruby:dalli", () => each((k) => m.set(k, value)));
    await report("get:plain:dalli", () => each((k) => m.get(k, raw)));
    await report("get:ruby:dalli", () => each((k) => m.get(k)));
    await report("multiget:ruby:dalli", () => m.getMulti(key1, key2, key3, key4, key5, key6));
    await report("missing:ruby:dalli", () =>
      each(async (k) => {
        await m.delete(k).catch(() => null);
        await m.get(k).catch(() => null);
      }, keys),
    );
    await report("mixed:ruby:dalli", async () => {
      await each((k) => m.set(k, value), keys);
      await each((k) => m.get(k), keys);
      await each(async (k) => {
        await m.set(k, value);
        await m.get(k);
      }, keys);
    });
    await report("mixedq:ruby:dalli", async () => {
      await m.multi(() => each((k) => m.set(k, value), keys));
      await each((k) => m.get(k), keys);
      await m.multi(() => m.set(key1, value));
      await m.get(key1);
      await m.set(key2, value);
      await m.multi(async () => {
        await m.replace(key2, value);
        await m.delete(key3);
        await m.add(key3, value);
      });
      await m.get(key2);
      await m.multi(() => m.set(key3, value));
      await m.get(key3);
    });

    const counter = "foocount";
    await report("incr:ruby:dalli", () => m.incr(counter, 1, 0, 1));
    for (let i = 0; i < n; i++) await m.decr(counter, 1);

    expect(await m.incr(counter, 0)).toBe(0);
  });
});
