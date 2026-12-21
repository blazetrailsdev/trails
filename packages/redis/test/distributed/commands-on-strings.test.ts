import { CannotDistribute } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsOnStrings", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("mget", async () => {
    await r().set("foo", "s1");
    await r().set("bar", "s2");

    expect(await r().mget("foo", "bar")).toEqual(["s1", "s2"]);
    expect(await r().mget("foo", "bar", "baz")).toEqual(["s1", "s2", null]);
    expect(await r().mget(["foo", "bar", "baz"])).toEqual(["s1", "s2", null]);
  });

  it("mget mapped", async () => {
    await r().set("foo", "s1");
    await r().set("bar", "s2");

    let response = await r().mappedMget("foo", "bar");

    expect(response["foo"]).toBe("s1");
    expect(response["bar"]).toBe("s2");

    response = await r().mappedMget("foo", "bar", "baz");

    expect(response["foo"]).toBe("s1");
    expect(response["bar"]).toBe("s2");
    expect(response["baz"]).toBeNull();
  });

  it("mset", () => {
    expect(() => r().mset("foo", "s1", "bar", "s2")).toThrow(CannotDistribute);
  });

  it("lcs with keys on different nodes", async () => {
    await expect(async () => {
      await r().lcs("foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });

  it("mset mapped", () => {
    expect(() => r().mappedMset({ foo: "s1", bar: "s2" })).toThrow(CannotDistribute);
  });

  it("msetnx", async () => {
    await expect(async () => {
      await r().set("foo", "s1");
      r().msetnx("foo", "s2", "bar", "s3");
    }).rejects.toThrow(CannotDistribute);
  });

  it("msetnx mapped", async () => {
    await expect(async () => {
      await r().set("foo", "s1");
      r().mappedMsetnx({ foo: "s2", bar: "s3" });
    }).rejects.toThrow(CannotDistribute);
  });

  it("bitop", async () => {
    await expect(async () => {
      await r().set("foo", "a");
      await r().set("bar", "b");

      await r().bitop("and", "foo&bar", "foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });

  it("mapped mget in a pipeline returns hash", async () => {
    await expect(async () => {
      await r().set("{1}foo", "s1");
      await r().set("{1}bar", "s2");

      const result = await r().pipelined((pipeline: { mappedMget(...keys: string[]): unknown }) => {
        pipeline.mappedMget("{1}foo", "{1}bar");
      });

      expect((result as unknown[])[0]).toEqual({ "{1}foo": "s1", "{1}bar": "s2" });
    }).rejects.toThrow(CannotDistribute);
  });

  it("bitfield", () => {});
});
