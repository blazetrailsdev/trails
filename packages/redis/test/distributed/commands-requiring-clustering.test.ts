import { bytes } from "@blazetrails/ruby-compat/string/bytes";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsRequiringClustering", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("rename", async () => {
    await r().set("{qux}foo", "s1");
    await r().rename("{qux}foo", "{qux}bar");

    expect(await r().get("{qux}bar")).toBe("s1");
    expect(await r().get("{qux}foo")).toBeNull();
  });

  it("renamenx", async () => {
    await r().set("{qux}foo", "s1");
    await r().set("{qux}bar", "s2");

    expect(await r().renamenx("{qux}foo", "{qux}bar")).toBe(false);

    expect(await r().get("{qux}foo")).toBe("s1");
    expect(await r().get("{qux}bar")).toBe("s2");
  });

  it("lmove", async () => {
    await t.targetVersion("6.2", async () => {
      await r().rpush("{qux}foo", "s1");
      await r().rpush("{qux}foo", "s2");
      await r().rpush("{qux}bar", "s3");
      await r().rpush("{qux}bar", "s4");

      expect(await r().lmove("{qux}foo", "{qux}bar", "LEFT", "RIGHT")).toBe("s1");
      expect(await r().lrange("{qux}foo", 0, -1)).toEqual(["s2"]);
      expect(await r().lrange("{qux}bar", 0, -1)).toEqual(["s3", "s4", "s1"]);
    });
  });

  it("brpoplpush", async () => {
    await r().rpush("{qux}foo", "s1");
    await r().rpush("{qux}foo", "s2");

    expect(await r().brpoplpush("{qux}foo", "{qux}bar", { timeout: 1 })).toBe("s2");
    expect(await r().lrange("{qux}bar", 0, -1)).toEqual(["s2"]);
  });

  it("rpoplpush", async () => {
    await r().rpush("{qux}foo", "s1");
    await r().rpush("{qux}foo", "s2");

    expect(await r().rpoplpush("{qux}foo", "{qux}bar")).toBe("s2");
    expect(await r().lrange("{qux}bar", 0, -1)).toEqual(["s2"]);
    expect(await r().rpoplpush("{qux}foo", "{qux}bar")).toBe("s1");
    expect(await r().lrange("{qux}bar", 0, -1)).toEqual(["s1", "s2"]);
  });

  it("smove", async () => {
    await r().sadd("{qux}foo", "s1");
    await r().sadd("{qux}bar", "s2");

    expect(await r().smove("{qux}foo", "{qux}bar", "s1")).toBeTruthy();
    expect(await r().sismember("{qux}bar", "s1")).toBeTruthy();
  });

  it("sinter", async () => {
    await r().sadd("{qux}foo", "s1");
    await r().sadd("{qux}foo", "s2");
    await r().sadd("{qux}bar", "s2");

    expect(await r().sinter("{qux}foo", "{qux}bar")).toEqual(["s2"]);
  });

  it("sinterstore", async () => {
    await r().sadd("{qux}foo", "s1");
    await r().sadd("{qux}foo", "s2");
    await r().sadd("{qux}bar", "s2");

    await r().sinterstore("{qux}baz", "{qux}foo", "{qux}bar");

    expect(await r().smembers("{qux}baz")).toEqual(["s2"]);
  });

  it("sunion", async () => {
    await r().sadd("{qux}foo", "s1");
    await r().sadd("{qux}foo", "s2");
    await r().sadd("{qux}bar", "s2");
    await r().sadd("{qux}bar", "s3");

    expect((await r().sunion("{qux}foo", "{qux}bar")).sort()).toEqual(["s1", "s2", "s3"]);
  });

  it("sunionstore", async () => {
    await r().sadd("{qux}foo", "s1");
    await r().sadd("{qux}foo", "s2");
    await r().sadd("{qux}bar", "s2");
    await r().sadd("{qux}bar", "s3");

    await r().sunionstore("{qux}baz", "{qux}foo", "{qux}bar");

    expect((await r().smembers("{qux}baz")).sort()).toEqual(["s1", "s2", "s3"]);
  });

  it("sdiff", async () => {
    await r().sadd("{qux}foo", "s1");
    await r().sadd("{qux}foo", "s2");
    await r().sadd("{qux}bar", "s2");
    await r().sadd("{qux}bar", "s3");

    expect(await r().sdiff("{qux}foo", "{qux}bar")).toEqual(["s1"]);
    expect(await r().sdiff("{qux}bar", "{qux}foo")).toEqual(["s3"]);
  });

  it("sdiffstore", async () => {
    await r().sadd("{qux}foo", "s1");
    await r().sadd("{qux}foo", "s2");
    await r().sadd("{qux}bar", "s2");
    await r().sadd("{qux}bar", "s3");

    await r().sdiffstore("{qux}baz", "{qux}foo", "{qux}bar");

    expect(await r().smembers("{qux}baz")).toEqual(["s1"]);
  });

  it("sort", async () => {
    await r().set("{qux}foo:1", "s1");
    await r().set("{qux}foo:2", "s2");

    await r().rpush("{qux}bar", "1");
    await r().rpush("{qux}bar", "2");

    expect(await r().sort("{qux}bar", { get: "{qux}foo:*", limit: [0, 1] })).toEqual(["s1"]);
    expect(
      await r().sort("{qux}bar", { get: "{qux}foo:*", limit: [0, 1], order: "desc alpha" }),
    ).toEqual(["s2"]);
  });

  it("sort with an array of gets", async () => {
    await r().set("{qux}foo:1:a", "s1a");
    await r().set("{qux}foo:1:b", "s1b");

    await r().set("{qux}foo:2:a", "s2a");
    await r().set("{qux}foo:2:b", "s2b");

    await r().rpush("{qux}bar", "1");
    await r().rpush("{qux}bar", "2");

    const get = ["{qux}foo:*:a", "{qux}foo:*:b"];
    expect(await r().sort("{qux}bar", { get, limit: [0, 1] })).toEqual([["s1a", "s1b"]]);
    expect(await r().sort("{qux}bar", { get, limit: [0, 1], order: "desc alpha" })).toEqual([
      ["s2a", "s2b"],
    ]);
    expect(await r().sort("{qux}bar", { get })).toEqual([
      ["s1a", "s1b"],
      ["s2a", "s2b"],
    ]);
  });

  it("sort with store", async () => {
    await r().set("{qux}foo:1", "s1");
    await r().set("{qux}foo:2", "s2");

    await r().rpush("{qux}bar", "1");
    await r().rpush("{qux}bar", "2");

    await r().sort("{qux}bar", { get: "{qux}foo:*", store: "{qux}baz" });
    expect(await r().lrange("{qux}baz", 0, -1)).toEqual(["s1", "s2"]);
  });

  it("sort ro", async () => {
    await t.targetVersion("7.0.0", async () => {
      await r().set("{qux}foo:1", "s1");
      await r().set("{qux}foo:2", "s2");

      await r().rpush("{qux}bar", "1");
      await r().rpush("{qux}bar", "2");

      expect(await r().sortRo("{qux}bar", { get: "{qux}foo:*", limit: [0, 1] })).toEqual(["s1"]);
      expect(
        await r().sortRo("{qux}bar", { get: "{qux}foo:*", limit: [0, 1], order: "desc alpha" }),
      ).toEqual(["s2"]);
    });
  });

  it("sort ro with an array of gets", async () => {
    await t.targetVersion("7.0.0", async () => {
      await r().set("{qux}foo:1:a", "s1a");
      await r().set("{qux}foo:1:b", "s1b");

      await r().set("{qux}foo:2:a", "s2a");
      await r().set("{qux}foo:2:b", "s2b");

      await r().rpush("{qux}bar", "1");
      await r().rpush("{qux}bar", "2");

      expect(await r().sortRo("{qux}bar", { get: ["{qux}foo:*:a", "{qux}foo:*:b"] })).toEqual([
        ["s1a", "s1b"],
        ["s2a", "s2b"],
      ]);
    });
  });

  it("sort with get hash returns the element itself", async () => {
    await r().set("{qux}foo:1", "s1");
    await r().set("{qux}foo:2", "s2");

    await r().rpush("{qux}bar", "1");
    await r().rpush("{qux}bar", "2");

    expect(await r().sort("{qux}bar", { get: "#" })).toEqual(["1", "2"]);
    expect(await r().sort("{qux}bar", { get: ["#", "{qux}foo:*"] })).toEqual([
      ["1", "s1"],
      ["2", "s2"],
    ]);
  });

  it("sort ro with get hash returns the element itself", async () => {
    await t.targetVersion("7.0.0", async () => {
      await r().set("{qux}foo:1", "s1");
      await r().set("{qux}foo:2", "s2");

      await r().rpush("{qux}bar", "1");
      await r().rpush("{qux}bar", "2");

      expect(await r().sortRo("{qux}bar", { get: "#" })).toEqual(["1", "2"]);
      expect(await r().sortRo("{qux}bar", { get: ["#", "{qux}foo:*"] })).toEqual([
        ["1", "s1"],
        ["2", "s2"],
      ]);
    });
  });

  it("sort with by nosort keeps insertion order", async () => {
    await r().rpush("{qux}bar", "2");
    await r().rpush("{qux}bar", "1");

    expect(await r().sort("{qux}bar", { by: "nosort" })).toEqual(["2", "1"]);
    expect(await r().sort("{qux}bar")).toEqual(["1", "2"]);
  });

  it("sort ro with by nosort keeps insertion order", async () => {
    await t.targetVersion("7.0.0", async () => {
      await r().rpush("{qux}bar", "2");
      await r().rpush("{qux}bar", "1");

      expect(await r().sortRo("{qux}bar", { by: "nosort" })).toEqual(["2", "1"]);
      expect(await r().sortRo("{qux}bar")).toEqual(["1", "2"]);
    });
  });

  it("bitop", async () => {
    await r().set("{qux}foo", "a");
    await r().set("{qux}bar", "b");

    await r().bitop("and", "{qux}foo&bar", "{qux}foo", "{qux}bar");
    expect(await r().get("{qux}foo&bar")).toBe("\x60");
    await r().bitop("or", "{qux}foo|bar", "{qux}foo", "{qux}bar");
    expect(await r().get("{qux}foo|bar")).toBe("\x63");
    await r().bitop("xor", "{qux}foo^bar", "{qux}foo", "{qux}bar");
    expect(await r().get("{qux}foo^bar")).toBe("\x03");
    await r().bitop("not", "{qux}~foo", "{qux}foo");
    expect(bytes((await r().get("{qux}~foo")) as string)).toEqual([0x9e]);
  });
});
