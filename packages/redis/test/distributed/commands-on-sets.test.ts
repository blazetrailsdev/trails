import { CannotDistribute } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { Distributed } from "../helper.js";
import { Sets } from "../lint/sets.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsOnSets", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Sets(t, [
    "smove",
    "sinter",
    "sinterstore",
    "sunion",
    "sunionstore",
    "sdiff",
    "sdiffstore",
    "sscan",
  ]);

  it("smove", async () => {
    await expect(async () => {
      await r().sadd("foo", "s1");
      await r().sadd("bar", "s2");

      await r().smove("foo", "bar", "s1");
    }).rejects.toThrow(CannotDistribute);
  });

  it("sinter", async () => {
    await expect(async () => {
      await r().sadd("foo", "s1");
      await r().sadd("foo", "s2");
      await r().sadd("bar", "s2");

      await r().sinter("foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });

  it("sinterstore", async () => {
    await expect(async () => {
      await r().sadd("foo", "s1");
      await r().sadd("foo", "s2");
      await r().sadd("bar", "s2");

      await r().sinterstore("baz", "foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });

  it("sunion", async () => {
    await expect(async () => {
      await r().sadd("foo", "s1");
      await r().sadd("foo", "s2");
      await r().sadd("bar", "s2");
      await r().sadd("bar", "s3");

      await r().sunion("foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });

  it("sunionstore", async () => {
    await expect(async () => {
      await r().sadd("foo", "s1");
      await r().sadd("foo", "s2");
      await r().sadd("bar", "s2");
      await r().sadd("bar", "s3");

      await r().sunionstore("baz", "foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });

  it("sdiff", async () => {
    await expect(async () => {
      await r().sadd("foo", "s1");
      await r().sadd("foo", "s2");
      await r().sadd("bar", "s2");
      await r().sadd("bar", "s3");

      await r().sdiff("foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });

  it("sdiffstore", async () => {
    await expect(async () => {
      await r().sadd("foo", "s1");
      await r().sadd("foo", "s2");
      await r().sadd("bar", "s2");
      await r().sadd("bar", "s3");

      await r().sdiffstore("baz", "foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });

  it("sdiffcard with keys on different nodes", async () => {
    await expect(async () => {
      await r().sdiffcard("foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });

  it("sunioncard with keys on different nodes", async () => {
    await expect(async () => {
      await r().sunioncard("foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });

  it("sintercard with keys on different nodes", async () => {
    await expect(async () => {
      await r().sintercard("foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });

  it("sscan", async () => {
    await r().sadd("foo", "s1");
    await r().sadd("foo", "s2");
    await r().sadd("bar", "s2");
    await r().sadd("bar", "s3");

    const [cursor, vals] = await r().sscan("foo", 0);
    expect(cursor).toBe("0");
    expect(vals.sort()).toEqual(["s1", "s2"]);
  });

  it("sscan each", async () => {
    await r().sadd("foo", "s1");
    await r().sadd("foo", "s2");
    await r().sadd("bar", "s2");
    await r().sadd("bar", "s3");

    const vals = (await (r().sscanEach("foo") as Enumerator).toA()) as string[];
    expect(vals.sort()).toEqual(["s1", "s2"]);
  });
});
