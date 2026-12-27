import { CannotDistribute } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed } from "../helper.js";
import { SortedSets } from "../lint/sorted-sets.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsOnSortedSets", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  SortedSets(t, [
    "zrangestore",
    "zpopmax",
    "zpopmin",
    "zremrangebylex",
    "zlexcount",
    "zrangebylex",
    "zrevrangebylex",
    "zunion",
    "zunion with weights",
    "zunion with aggregate",
    "zunionstore",
    "zunionstore with weights",
    "zunionstore with aggregate",
    "zdiff",
    "zdiffstore",
    "zinter",
    "zinter with weights",
    "zinter with aggregate",
    "zinterstore",
    "zinterstore with weights",
    "zinterstore with aggregate",
    "zscan",
  ]);

  it("zrangestore", async () => {
    await expect(
      t.targetVersion("6.2", async () => {
        await r().zadd("foo", 1, "s1");
        await r().zadd("foo", 2, "s2");
        await r().zadd("foo", 3, "s3");

        await r().zrangestore("bar", "foo", 0, 1);
        await r().zrange("bar", 0, -1);

        await r().zrangestore("baz", "foo", 2, 3, { byScore: true });
        await r().zrange("baz", 0, -1);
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

        await r().zinter("foo", "bar");
        await r().zinter("foo", "bar", { withScores: true });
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

        await r().zinter("foo", "bar");
        await r().zinter("foo", "bar", { withScores: true });

        await r().zinter("foo", "bar", { aggregate: "min" });
        await r().zinter("foo", "bar", { aggregate: "min", withScores: true });

        await r().zinter("foo", "bar", { aggregate: "max" });
        await r().zinter("foo", "bar", { aggregate: "max", withScores: true });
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

        await r().zinter("foo", "bar");
        await r().zinter("foo", "bar", { withScores: true });

        await r().zinter("foo", "bar", { weights: [10, 1] });
        await r().zinter("foo", "bar", { weights: [10, 1], withScores: true });
      }),
    ).rejects.toThrow(CannotDistribute);
  });

  it("zinterstore", async () => {
    await expect(async () => {
      await r().zadd("foo", 1, "s1");
      await r().zadd("bar", 2, "s1");
      await r().zadd("foo", 3, "s3");
      await r().zadd("bar", 4, "s4");

      await r().zinterstore("foobar", ["foo", "bar"]);
      await r().zrange("foobar", 0, -1);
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

      await r().zinterstore("foobar", ["foo", "bar"]);
      await r().zrange("foobar", 0, -1);
      await r().zscore("foobar", "s2");
      await r().zscore("foobar", "s3");

      await r().zinterstore("foobar", ["foo", "bar"], { aggregate: "min" });
      await r().zrange("foobar", 0, -1);
      await r().zscore("foobar", "s2");
      await r().zscore("foobar", "s3");

      await r().zinterstore("foobar", ["foo", "bar"], { aggregate: "max" });
      await r().zrange("foobar", 0, -1);
      await r().zscore("foobar", "s2");
      await r().zscore("foobar", "s3");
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

      await r().zinterstore("foobar", ["foo", "bar"]);
      await r().zrange("foobar", 0, -1);

      await r().zinterstore("foobar", ["foo", "bar"], { weights: [10, 1] });
      await r().zrange("foobar", 0, -1);

      await r().zscore("foobar", "s2");
      await r().zscore("foobar", "s3");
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

        await r().zunion("foo", "bar");
        await r().zunion("foo", "bar", { withScores: true });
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

        await r().zunion("foo", "bar", { aggregate: "min" });
        await r().zunion("foo", "bar", { aggregate: "min", withScores: true });

        await r().zunion("foo", "bar", { aggregate: "max" });
        await r().zunion("foo", "bar", { aggregate: "max", withScores: true });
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

        await r().zunion("foo", "bar");
        await r().zunion("foo", "bar", { withScores: true });

        await r().zunion("foo", "bar", { weights: [10, 1] });
        await r().zunion("foo", "bar", { weights: [10, 1], withScores: true });
      }),
    ).rejects.toThrow(CannotDistribute);
  });

  it("zunionstore", async () => {
    await expect(async () => {
      await r().zadd("foo", 1, "s1");
      await r().zadd("bar", 2, "s2");
      await r().zadd("foo", 3, "s3");
      await r().zadd("bar", 4, "s4");

      await r().zunionstore("foobar", ["foo", "bar"]);
      await r().zrange("foobar", 0, -1);
    }).rejects.toThrow(CannotDistribute);
  });

  it("zunionstore with aggregate", async () => {
    await expect(async () => {
      await r().zadd("foo", 1, "s1");
      await r().zadd("foo", 2, "s2");
      await r().zadd("bar", 4, "s2");
      await r().zadd("bar", 3, "s3");

      await r().zunionstore("foobar", ["foo", "bar"]);
      await r().zrange("foobar", 0, -1);

      await r().zunionstore("foobar", ["foo", "bar"], { aggregate: "min" });
      await r().zrange("foobar", 0, -1);

      await r().zunionstore("foobar", ["foo", "bar"], { aggregate: "max" });
      await r().zrange("foobar", 0, -1);
    }).rejects.toThrow(CannotDistribute);
  });

  it("zunionstore with weights", async () => {
    await expect(async () => {
      await r().zadd("foo", 1, "s1");
      await r().zadd("foo", 3, "s3");
      await r().zadd("bar", 20, "s2");
      await r().zadd("bar", 40, "s4");

      await r().zunionstore("foobar", ["foo", "bar"]);
      await r().zrange("foobar", 0, -1);

      await r().zunionstore("foobar", ["foo", "bar"], { weights: [10, 1] });
      await r().zrange("foobar", 0, -1);
    }).rejects.toThrow(CannotDistribute);
  });

  it("zdiff", async () => {
    await expect(
      t.targetVersion("6.2", async () => {
        await r().zadd("foo", 1, "s1");
        await r().zadd("foo", 2, "s2");
        await r().zadd("bar", 3, "s1");
        await r().zadd("bar", 5, "s3");

        await r().zdiff("foo", "foo");
        await r().zdiff("foo");

        await r().zdiff("foo", "bar");
        await r().zdiff("foo", "bar", { withScores: true });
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

        await r().zdiffstore("baz", ["foo", "foo"]);
        await r().zdiffstore("baz", ["foo"]);
        await r().zrange("baz", 0, -1);

        await r().zdiffstore("baz", ["foo", "bar"]);
        await r().zrange("baz", 0, -1);
      }),
    ).rejects.toThrow(CannotDistribute);
  });
});
