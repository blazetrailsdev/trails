import { CannotDistribute } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsOnSortedSets", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("zrangestore", async () => {
    await expect(
      t.targetVersion("6.2", async () => {
        await r().zadd("foo", 1, "s1");
        await r().zadd("foo", 2, "s2");
        await r().zadd("foo", 3, "s3");

        expect(await r().zrangestore("bar", "foo", 0, 1)).toBe(2);
        expect(await r().zrange("bar", 0, -1)).toEqual(["s1", "s2"]);

        expect(await r().zrangestore("baz", "foo", 2, 3, { byScore: true })).toBe(2);
        expect(await r().zrange("baz", 0, -1)).toEqual(["s2", "s3"]);
      }),
    ).rejects.toThrow(CannotDistribute);
  });

  it("zinter", async () => {
    await expect(
      t.targetVersion("6.2", async () => {
        await r().zadd("foo", 1, "s1");
        await r().zadd("bar", 2, "s1");
        await r().zadd("foo", 3, "s3");
        await r().zadd("bar", 4, "s4");

        expect(await r().zinter("foo", "bar")).toEqual(["s1"]);
        expect(await r().zinter("foo", "bar", { withScores: true })).toEqual([["s1", 3.0]]);
      }),
    ).rejects.toThrow(CannotDistribute);
  });

  it("zintercard with keys on different nodes", async () => {
    await expect(async () => {
      await r().zintercard("foo", "bar");
    }).rejects.toThrow(CannotDistribute);
  });

  it("zinter with aggregate", async () => {
    await expect(
      t.targetVersion("6.2", async () => {
        await r().zadd("foo", 1, "s1");
        await r().zadd("foo", 2, "s2");
        await r().zadd("foo", 3, "s3");
        await r().zadd("bar", 20, "s2");
        await r().zadd("bar", 30, "s3");
        await r().zadd("bar", 40, "s4");

        expect(await r().zinter("foo", "bar")).toEqual(["s2", "s3"]);
        expect(await r().zinter("foo", "bar", { withScores: true })).toEqual([
          ["s2", 22.0],
          ["s3", 33.0],
        ]);

        expect(await r().zinter("foo", "bar", { aggregate: "min" })).toEqual(["s2", "s3"]);
        expect(await r().zinter("foo", "bar", { aggregate: "min", withScores: true })).toEqual([
          ["s2", 2.0],
          ["s3", 3.0],
        ]);

        expect(await r().zinter("foo", "bar", { aggregate: "max" })).toEqual(["s2", "s3"]);
        expect(await r().zinter("foo", "bar", { aggregate: "max", withScores: true })).toEqual([
          ["s2", 20.0],
          ["s3", 30.0],
        ]);
      }),
    ).rejects.toThrow(CannotDistribute);
  });

  it("zinter with weights", async () => {
    await expect(
      t.targetVersion("6.2", async () => {
        await r().zadd("foo", 1, "s1");
        await r().zadd("foo", 2, "s2");
        await r().zadd("foo", 3, "s3");
        await r().zadd("bar", 20, "s2");
        await r().zadd("bar", 30, "s3");
        await r().zadd("bar", 40, "s4");

        expect(await r().zinter("foo", "bar")).toEqual(["s2", "s3"]);
        expect(await r().zinter("foo", "bar", { withScores: true })).toEqual([
          ["s2", 22.0],
          ["s3", 33.0],
        ]);

        expect(await r().zinter("foo", "bar", { weights: [10, 1] })).toEqual(["s2", "s3"]);
        expect(await r().zinter("foo", "bar", { weights: [10, 1], withScores: true })).toEqual([
          ["s2", 40.0],
          ["s3", 60.0],
        ]);
      }),
    ).rejects.toThrow(CannotDistribute);
  });

  it("zinterstore", async () => {
    await expect(async () => {
      await r().zadd("foo", 1, "s1");
      await r().zadd("bar", 2, "s1");
      await r().zadd("foo", 3, "s3");
      await r().zadd("bar", 4, "s4");

      expect(await r().zinterstore("foobar", ["foo", "bar"])).toBe(1);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s1"]);
    }).rejects.toThrow(CannotDistribute);
  });

  it("zinterstore with aggregate", async () => {
    await expect(async () => {
      await r().zadd("foo", 1, "s1");
      await r().zadd("foo", 2, "s2");
      await r().zadd("foo", 3, "s3");
      await r().zadd("bar", 20, "s2");
      await r().zadd("bar", 30, "s3");
      await r().zadd("bar", 40, "s4");

      expect(await r().zinterstore("foobar", ["foo", "bar"])).toBe(2);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s2", "s3"]);
      expect(await r().zscore("foobar", "s2")).toBe(22.0);
      expect(await r().zscore("foobar", "s3")).toBe(33.0);

      expect(await r().zinterstore("foobar", ["foo", "bar"], { aggregate: "min" })).toBe(2);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s2", "s3"]);
      expect(await r().zscore("foobar", "s2")).toBe(2.0);
      expect(await r().zscore("foobar", "s3")).toBe(3.0);

      expect(await r().zinterstore("foobar", ["foo", "bar"], { aggregate: "max" })).toBe(2);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s2", "s3"]);
      expect(await r().zscore("foobar", "s2")).toBe(20.0);
      expect(await r().zscore("foobar", "s3")).toBe(30.0);
    }).rejects.toThrow(CannotDistribute);
  });

  it("zinterstore with weights", async () => {
    await expect(async () => {
      await r().zadd("foo", 1, "s1");
      await r().zadd("foo", 2, "s2");
      await r().zadd("foo", 3, "s3");
      await r().zadd("bar", 20, "s2");
      await r().zadd("bar", 30, "s3");
      await r().zadd("bar", 40, "s4");

      expect(await r().zinterstore("foobar", ["foo", "bar"])).toBe(2);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s2", "s3"]);

      expect(await r().zinterstore("foobar", ["foo", "bar"], { weights: [10, 1] })).toBe(2);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s2", "s3"]);

      expect(await r().zscore("foobar", "s2")).toBe(40.0);
      expect(await r().zscore("foobar", "s3")).toBe(60.0);
    }).rejects.toThrow(CannotDistribute);
  });

  it("zlexcount", () => {});

  it("zpopmax", () => {});

  it("zpopmin", () => {});

  it("zrangebylex", () => {});

  it("zremrangebylex", () => {});

  it("zrevrangebylex", () => {});

  it("zscan", () => {});

  it("zunion", async () => {
    await expect(
      t.targetVersion("6.2", async () => {
        await r().zadd("foo", 1, "s1");
        await r().zadd("foo", 2, "s2");
        await r().zadd("bar", 3, "s1");
        await r().zadd("bar", 5, "s3");

        expect(await r().zunion("foo", "bar")).toEqual(["s2", "s1", "s3"]);
        expect(await r().zunion("foo", "bar", { withScores: true })).toEqual([
          ["s2", 2.0],
          ["s1", 4.0],
          ["s3", 5.0],
        ]);
      }),
    ).rejects.toThrow(CannotDistribute);
  });

  it("zunion with aggregate", async () => {
    await expect(
      t.targetVersion("6.2", async () => {
        await r().zadd("foo", 1, "s1");
        await r().zadd("foo", 20, "s2");
        await r().zadd("foo", 3, "s3");
        await r().zadd("bar", 2, "s2");
        await r().zadd("bar", 30, "s3");
        await r().zadd("bar", 100, "s4");

        expect(await r().zunion("foo", "bar", { aggregate: "min" })).toEqual([
          "s1",
          "s2",
          "s3",
          "s4",
        ]);
        expect(await r().zunion("foo", "bar", { aggregate: "min", withScores: true })).toEqual([
          ["s1", 1.0],
          ["s2", 2.0],
          ["s3", 3.0],
          ["s4", 100.0],
        ]);

        expect(await r().zunion("foo", "bar", { aggregate: "max" })).toEqual([
          "s1",
          "s2",
          "s3",
          "s4",
        ]);
        expect(await r().zunion("foo", "bar", { aggregate: "max", withScores: true })).toEqual([
          ["s1", 1.0],
          ["s2", 20.0],
          ["s3", 30.0],
          ["s4", 100.0],
        ]);
      }),
    ).rejects.toThrow(CannotDistribute);
  });

  it("zunion with weights", async () => {
    await expect(
      t.targetVersion("6.2", async () => {
        await r().zadd("foo", 1, "s1");
        await r().zadd("foo", 2, "s2");
        await r().zadd("foo", 3, "s3");
        await r().zadd("bar", 20, "s2");
        await r().zadd("bar", 30, "s3");
        await r().zadd("bar", 100, "s4");

        expect(await r().zunion("foo", "bar")).toEqual(["s1", "s2", "s3", "s4"]);
        expect(await r().zunion("foo", "bar", { withScores: true })).toEqual([
          ["s1", 1.0],
          ["s2", 22.0],
          ["s3", 33.0],
          ["s4", 100.0],
        ]);

        expect(await r().zunion("foo", "bar", { weights: [10, 1] })).toEqual([
          "s1",
          "s2",
          "s3",
          "s4",
        ]);
        expect(await r().zunion("foo", "bar", { weights: [10, 1], withScores: true })).toEqual([
          ["s1", 10.0],
          ["s2", 40.0],
          ["s3", 60.0],
          ["s4", 100.0],
        ]);
      }),
    ).rejects.toThrow(CannotDistribute);
  });

  it("zunionstore", async () => {
    await expect(async () => {
      await r().zadd("foo", 1, "s1");
      await r().zadd("bar", 2, "s2");
      await r().zadd("foo", 3, "s3");
      await r().zadd("bar", 4, "s4");

      expect(await r().zunionstore("foobar", ["foo", "bar"])).toBe(4);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s1", "s2", "s3", "s4"]);
    }).rejects.toThrow(CannotDistribute);
  });

  it("zunionstore with aggregate", async () => {
    await expect(async () => {
      await r().zadd("foo", 1, "s1");
      await r().zadd("foo", 2, "s2");
      await r().zadd("bar", 4, "s2");
      await r().zadd("bar", 3, "s3");

      expect(await r().zunionstore("foobar", ["foo", "bar"])).toBe(3);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s1", "s3", "s2"]);

      expect(await r().zunionstore("foobar", ["foo", "bar"], { aggregate: "min" })).toBe(3);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s1", "s2", "s3"]);

      expect(await r().zunionstore("foobar", ["foo", "bar"], { aggregate: "max" })).toBe(3);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s1", "s3", "s2"]);
    }).rejects.toThrow(CannotDistribute);
  });

  it("zunionstore with weights", async () => {
    await expect(async () => {
      await r().zadd("foo", 1, "s1");
      await r().zadd("foo", 3, "s3");
      await r().zadd("bar", 20, "s2");
      await r().zadd("bar", 40, "s4");

      expect(await r().zunionstore("foobar", ["foo", "bar"])).toBe(4);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s1", "s3", "s2", "s4"]);

      expect(await r().zunionstore("foobar", ["foo", "bar"], { weights: [10, 1] })).toBe(4);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s1", "s2", "s3", "s4"]);
    }).rejects.toThrow(CannotDistribute);
  });

  it("zdiff", async () => {
    await expect(
      t.targetVersion("6.2", async () => {
        await r().zadd("foo", 1, "s1");
        await r().zadd("foo", 2, "s2");
        await r().zadd("bar", 3, "s1");
        await r().zadd("bar", 5, "s3");

        expect(await r().zdiff("foo", "foo")).toEqual([]);
        expect(await r().zdiff("foo")).toEqual(["s1", "s2"]);

        expect(await r().zdiff("foo", "bar")).toEqual(["s2"]);
        expect(await r().zdiff("foo", "bar", { withScores: true })).toEqual([["s2", 2.0]]);
      }),
    ).rejects.toThrow(CannotDistribute);
  });

  it("zdiffstore", async () => {
    await expect(
      t.targetVersion("6.2", async () => {
        await r().zadd("foo", 1, "s1");
        await r().zadd("foo", 2, "s2");
        await r().zadd("bar", 3, "s1");
        await r().zadd("bar", 5, "s3");

        expect(await r().zdiffstore("baz", ["foo", "foo"])).toBe(0);
        expect(await r().zdiffstore("baz", ["foo"])).toBe(2);
        expect(await r().zrange("baz", 0, -1)).toEqual(["s1", "s2"]);

        expect(await r().zdiffstore("baz", ["foo", "bar"])).toBe(1);
        expect(await r().zrange("baz", 0, -1)).toEqual(["s2"]);
      }),
    ).rejects.toThrow(CannotDistribute);
  });
});
