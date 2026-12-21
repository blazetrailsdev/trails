import type { Redis } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestCommandsOnHyperLogLog", () => {
  const t = new Client();
  let r: Redis;

  beforeEach(async (context) => {
    await t.setup(context);
    r = t.r;
  });

  afterEach(() => t.teardown());

  it("pfadd", async () => {
    expect(await r.pfadd("foo", "s1")).toBe(true);
    expect(await r.pfadd("foo", "s2")).toBe(true);
    expect(await r.pfadd("foo", "s1")).toBe(false);

    expect(await r.pfcount("foo")).toBe(2);
  });

  it("variadic pfadd", async () => {
    expect(await r.pfadd("foo", ["s1", "s2"])).toBe(true);
    expect(await r.pfadd("foo", ["s1", "s2", "s3"])).toBe(true);

    expect(await r.pfcount("foo")).toBe(3);
  });

  it("pfcount", async () => {
    expect(await r.pfcount("foo")).toBe(0);

    expect(await r.pfadd("foo", "s1")).toBe(true);

    expect(await r.pfcount("foo")).toBe(1);
  });

  it("variadic pfcount", async () => {
    expect(await r.pfcount(["{1}foo", "{1}bar"])).toBe(0);

    expect(await r.pfadd("{1}foo", "s1")).toBe(true);
    expect(await r.pfadd("{1}bar", "s1")).toBe(true);
    expect(await r.pfadd("{1}bar", "s2")).toBe(true);

    expect(await r.pfcount("{1}foo", "{1}bar")).toBe(2);
  });

  it("variadic pfcount expanded", async () => {
    expect(await r.pfcount("{1}foo", "{1}bar")).toBe(0);

    expect(await r.pfadd("{1}foo", "s1")).toBe(true);
    expect(await r.pfadd("{1}bar", "s1")).toBe(true);
    expect(await r.pfadd("{1}bar", "s2")).toBe(true);

    expect(await r.pfcount("{1}foo", "{1}bar")).toBe(2);
  });

  it("pfmerge", async () => {
    await r.pfadd("foo", "s1");
    await r.pfadd("bar", "s2");

    expect(await r.pfmerge("res", "foo", "bar")).toBe(true);
    expect(await r.pfcount("res")).toBe(2);
  });

  it("variadic pfmerge expanded", async () => {
    await r.pfadd("{1}foo", ["foo", "bar", "zap", "a"]);
    await r.pfadd("{1}bar", ["a", "b", "c", "foo"]);
    expect(await r.pfmerge("{1}baz", "{1}foo", "{1}bar")).toBe(true);
  });
});
