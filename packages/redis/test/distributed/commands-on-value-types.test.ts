import { CannotDistribute } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed } from "../helper.js";
import { ValueTypes } from "../lint/value-types.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsOnValueTypes", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  ValueTypes(t, ["copy"]);

  it("del", async () => {
    await r().set("foo", "s1");
    await r().set("bar", "s2");
    await r().set("baz", "s3");

    expect((await r().keys("*")).sort()).toEqual(["bar", "baz", "foo"]);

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

    expect(await r().unlink("foo")).toBe(1);

    expect((await r().keys("*")).sort()).toEqual(["bar", "baz"]);

    expect(await r().unlink("bar", "baz")).toBe(2);

    expect((await r().keys("*")).sort()).toEqual([]);
  });

  it("unlink with array argument", async () => {
    await r().set("foo", "s1");
    await r().set("bar", "s2");
    await r().set("baz", "s3");

    expect((await r().keys("*")).sort()).toEqual(["bar", "baz", "foo"]);

    expect(await r().unlink(["foo"])).toBe(1);

    expect((await r().keys("*")).sort()).toEqual(["bar", "baz"]);

    expect(await r().unlink(["bar", "baz"])).toBe(2);

    expect((await r().keys("*")).sort()).toEqual([]);
  });

  it("randomkey", () => {
    expect(() => r().randomkey()).toThrow(CannotDistribute);
  });

  it("rename", async () => {
    await expect(async () => {
      await r().set("foo", "s1");
      await r().rename("foo", "bar");
    }).rejects.toThrow(CannotDistribute);

    expect(await r().get("foo")).toBe("s1");
    expect(await r().get("bar")).toBeNull();
  });

  it("renamenx", async () => {
    await expect(async () => {
      await r().set("foo", "s1");
      await r().rename("foo", "bar");
    }).rejects.toThrow(CannotDistribute);

    expect(await r().get("foo")).toBe("s1");
    expect(await r().get("bar")).toBeNull();
  });

  it("dbsize", async () => {
    expect(await r().dbsize()).toEqual([0]);

    await r().set("foo", "s1");

    expect(await r().dbsize()).toEqual([1]);
  });

  it("flushdb", async () => {
    await r().set("foo", "s1");
    await r().set("bar", "s2");

    expect(await r().dbsize()).toEqual([2]);

    await r().flushdb();

    expect(await r().dbsize()).toEqual([0]);
  });

  it("migrate", async () => {
    await r().set("foo", "s1");

    expect(() => r().migrate("foo", {})).toThrow(CannotDistribute);
  });

  it("copy", async () => {
    await r().set("foo", "s1");

    await expect(async () => {
      await r().copy("foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });
});
