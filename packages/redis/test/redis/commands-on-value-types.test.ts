import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";
import { ValueTypes } from "../lint/value-types.js";

describe.runIf(process.env.REDIS_URL)("TestCommandsOnValueTypes", () => {
  const t = new Client();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  ValueTypes(t);

  it("del", async () => {
    await r().set("foo", "s1");
    await r().set("bar", "s2");
    await r().set("baz", "s3");
    expect((await r().keys("*")).sort()).toEqual(["bar", "baz", "foo"]);
    expect(await r().del("")).toBe(0);
    expect(await r().del("foo")).toBe(1);
    expect((await r().keys("*")).sort()).toEqual(["bar", "baz"]);
    expect(await r().del("bar", "baz")).toBe(2);
    expect((await r().keys("*")).sort()).toEqual([]);
  });

  it("del with array argument", async () => {
    await r().set("foo", "s1");
    await r().set("bar", "s2");
    await r().set("baz", "s3");
    expect((await r().keys("*")).sort()).toEqual(["bar", "baz", "foo"]);
    expect(await r().del([])).toBe(0);
    expect(await r().del(["foo"])).toBe(1);
    expect((await r().keys("*")).sort()).toEqual(["bar", "baz"]);
    expect(await r().del(["bar", "baz"])).toBe(2);
    expect((await r().keys("*")).sort()).toEqual([]);
  });

  it("unlink", async () => {
    await r().set("foo", "s1");
    await r().set("bar", "s2");
    await r().set("baz", "s3");
    expect((await r().keys("*")).sort()).toEqual(["bar", "baz", "foo"]);
    expect(await r().unlink("")).toBe(0);
    expect((await r().keys("*")).sort()).toEqual(["bar", "baz", "foo"]);
    expect(await r().unlink("foo")).toBe(1);
    expect((await r().keys("*")).sort()).toEqual(["bar", "baz"]);
    expect(await r().unlink("bar", "baz")).toBe(2);
    expect((await r().keys("*")).sort()).toEqual([]);
  });

  it("unlink with array argument", async () => {
    await r().set("foo", "s1");
    await r().set("bar", "s2");
    await r().set("baz", "s3");
    await r().set("bad", "s4");
    expect((await r().keys("*")).sort()).toEqual(["bad", "bar", "baz", "foo"]);
    expect(await r().unlink([])).toBe(0);
    expect((await r().keys("*")).sort()).toEqual(["bad", "bar", "baz", "foo"]);
    expect(await r().unlink(["foo"])).toBe(1);
    expect((await r().keys("*")).sort()).toEqual(["bad", "bar", "baz"]);
    expect(await r().unlink(["bar", "baz"])).toBe(2);
    expect((await r().keys("*")).sort()).toEqual(["bad"]);
    expect(await r().unlink([["bad"]])).toBe(1);
    expect((await r().keys("*")).sort()).toEqual([]);
  });

  it("randomkey", async () => {
    expect(((await r().randomkey()) ?? "") === "").toBeTruthy();
    await r().set("foo", "s1");
    expect(await r().randomkey()).toBe("foo");
    await r().set("bar", "s2");
    for (let i = 0; i < 4; i++) {
      expect(["foo", "bar"].includes((await r().randomkey())!)).toBeTruthy();
    }
  });

  it("rename", async () => {
    await r().set("foo", "s1");
    await r().rename("foo", "bar");
    expect(await r().get("bar")).toBe("s1");
    expect(await r().get("foo")).toBeNull();
  });

  it("renamenx", async () => {
    await r().set("foo", "s1");
    await r().set("bar", "s2");
    expect(await r().renamenx("foo", "bar")).toBe(false);
    expect(await r().get("foo")).toBe("s1");
    expect(await r().get("bar")).toBe("s2");
  });

  it("dbsize", async () => {
    expect(await r().dbsize()).toBe(0);
    await r().set("foo", "s1");
    expect(await r().dbsize()).toBe(1);
  });

  it("flushdb", async () => {
    await r().set("foo", "s1");
    await r().set("bar", "s2");
    expect(await r().dbsize()).toBe(2);
    await r().flushdb();
    expect(await r().dbsize()).toBe(0);
    await r().set("foo", "s1");
    await r().set("bar", "s2");
    expect(await r().dbsize()).toBe(2);
    await r().flushdb({ async: false });
    expect(await r().dbsize()).toBe(0);
    await r().set("foo", "s1");
    await r().set("bar", "s2");
    expect(await r().dbsize()).toBe(2);
    await r().flushdb({ async: true });
    expect(await r().dbsize()).toBe(0);
    await t.redisMock({ flushdb: (args) => `+FLUSHDB ${args.toUpperCase()}` }, async (redis) => {
      expect(await redis.flushdb({ async: true })).toBe("FLUSHDB ASYNC");
    });
  });

  it("flushall", async () => {
    await t.redisMock({ flushall: () => "+FLUSHALL" }, async (redis) => {
      expect(await redis.flushall()).toBe("FLUSHALL");
    });
    await t.redisMock({ flushall: () => "+FLUSHALL" }, async (redis) => {
      expect(await redis.flushall({ async: false })).toBe("FLUSHALL");
    });
    await t.redisMock({ flushall: (args) => `+FLUSHALL ${args.toUpperCase()}` }, async (redis) => {
      expect(await redis.flushall({ async: true })).toBe("FLUSHALL ASYNC");
    });
  });

  it("migrate", async () => {
    await t.redisMock({ migrate: (...args) => args }, async (redis) => {
      const options = { host: "127.0.0.1", port: 1234 };

      let ex = await (async () => redis.migrate("foo", { port: options.port }))().catch((e) => e);
      await expect(Promise.reject(ex)).rejects.toThrow(RuntimeError);
      expect(/host not specified/.test(ex.message)).toBeTruthy();

      ex = await (async () => redis.migrate("foo", { host: options.host }))().catch((e) => e);
      await expect(Promise.reject(ex)).rejects.toThrow(RuntimeError);
      expect(/port not specified/.test(ex.message)).toBeTruthy();

      const defaultDb = redis._client.db;
      const defaultTimeout = Math.trunc(redis._client.timeout as number);

      let actual: unknown = await redis.migrate("foo", options);
      let expected = ["127.0.0.1", "1234", "foo", String(defaultDb), String(defaultTimeout)];
      expect(actual).toEqual(expected);

      actual = await redis.migrate("foo", { ...options, db: defaultDb + 1 });
      expected = ["127.0.0.1", "1234", "foo", String(defaultDb + 1), String(defaultTimeout)];
      expect(actual).toEqual(expected);

      actual = await redis.migrate("foo", { ...options, timeout: defaultTimeout + 1 });
      expected = ["127.0.0.1", "1234", "foo", String(defaultDb), String(defaultTimeout + 1)];
      expect(actual).toEqual(expected);

      actual = await redis.migrate("foo", { ...options, copy: true });
      expected = ["127.0.0.1", "1234", "foo", String(defaultDb), String(defaultTimeout), "COPY"];
      expect(actual).toEqual(expected);

      actual = await redis.migrate("foo", { ...options, replace: true });
      expected = ["127.0.0.1", "1234", "foo", String(defaultDb), String(defaultTimeout), "REPLACE"];
      expect(actual).toEqual(expected);

      actual = await redis.migrate(["foo", "bar", "baz"], options);
      expected = [
        "127.0.0.1",
        "1234",
        "",
        String(defaultDb),
        String(defaultTimeout),
        "KEYS",
        "foo",
        "bar",
        "baz",
      ];
      expect(actual).toEqual(expected);
    });
  });
});
