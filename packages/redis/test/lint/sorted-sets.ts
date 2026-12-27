import type { Redis } from "@blazetrails/redis";
import { CommandError } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { type Generic } from "../helper.js";
import { expect, it } from "vitest";

export function SortedSets(t: Generic, overriddenTests: string[] = []): void {
  const r = () => t.r as Redis;
  it("zadd", async () => {
    expect(await r().zcard("foo")).toBe(0);
    expect(await r().zadd("foo", 1, "s1")).toBe(true);
    expect(await r().zadd("foo", 1, "s1")).toBe(false);
    expect(await r().zcard("foo")).toBe(1);
    await r().del("foo");

    expect(await r().zcard("foo")).toBe(0);
    expect(await r().zadd("foo", 1, "s1", { xx: true })).toBe(false);
    await r().zadd("foo", 1, "s1");
    expect(await r().zadd("foo", 2, "s1", { xx: true })).toBe(false);
    expect(await r().zscore("foo", "s1")).toBe(2);
    await r().del("foo");

    expect(await r().zcard("foo")).toBe(0);
    expect(await r().zadd("foo", 1, "s1", { nx: true })).toBe(true);
    expect(await r().zadd("foo", 2, "s1", { nx: true })).toBe(false);
    expect(await r().zscore("foo", "s1")).toBe(1);
    expect(await r().zcard("foo")).toBe(1);
    await r().del("foo");

    expect(await r().zcard("foo")).toBe(0);
    expect(await r().zadd("foo", 1, "s1", { ch: true })).toBe(true);
    expect(await r().zadd("foo", 1, "s1", { ch: true })).toBe(false);
    expect(await r().zadd("foo", 2, "s1", { ch: true })).toBe(true);
    expect(await r().zcard("foo")).toBe(1);
    await r().del("foo");

    expect(await r().zadd("foo", 1, "s1", { incr: true })).toBe(1.0);
    expect(await r().zadd("foo", 10, "s1", { incr: true })).toBe(11.0);
    expect(await r().zadd("bar", "-inf", "s1", { incr: true })).toEqual(-Infinity);
    expect(await r().zadd("bar", "+inf", "s2", { incr: true })).toEqual(Infinity);
    await r().del("foo");
    await r().del("bar");

    await expect(async () => {
      await r().zadd("foo", 1, "s1", { xx: true, nx: true });
    }).rejects.toThrow(CommandError);
  });

  it("zadd keywords", () =>
    t.targetVersion("6.2", async () => {
      await r().zadd("foo", 2, "s1");

      await r().zadd("foo", 3, "s1", { lt: true });
      expect(await r().zscore("foo", "s1")).toBe(2.0);

      await r().zadd("foo", 1, "s1", { lt: true });
      expect(await r().zscore("foo", "s1")).toBe(1.0);

      expect(await r().zadd("foo", 3, "s2", { lt: true })).toBe(true);
      await r().del("foo");

      await r().zadd("foo", 2, "s1");

      await r().zadd("foo", 1, "s1", { gt: true });
      expect(await r().zscore("foo", "s1")).toBe(2.0);

      await r().zadd("foo", 3, "s1", { gt: true });
      expect(await r().zscore("foo", "s1")).toBe(3.0);

      expect(await r().zadd("foo", 1, "s2", { gt: true })).toBe(true);
      await r().del("foo");

      await expect(async () => {
        await r().zadd("foo", 1, "s1", { nx: true, gt: true });
      }).rejects.toThrow(CommandError);
    }));

  it("variadic zadd", async () => {
    expect(await r().zcard("foo")).toBe(0);

    expect(await r().zadd("foo", [1, "s1", 2, "s2"])).toBe(2);
    expect(await r().zcard("foo")).toBe(2);

    expect(await r().zadd("foo", [4, "s1", 5, "s2", 6, "s3"])).toBe(1);
    expect(await r().zcard("foo")).toBe(3);

    await r().del("foo");

    expect(await r().zcard("foo")).toBe(0);

    expect(
      await r().zadd("foo", [
        [1, "s1"],
        [2, "s2"],
      ]),
    ).toBe(2);
    expect(await r().zcard("foo")).toBe(2);

    expect(
      await r().zadd("foo", [
        [4, "s1"],
        [5, "s2"],
        [6, "s3"],
      ]),
    ).toBe(1);
    expect(await r().zcard("foo")).toBe(3);

    await r().del("foo");

    expect(await r().zcard("foo")).toBe(0);

    expect(await r().zadd("foo", [])).toBe(0);
    expect(await r().zcard("foo")).toBe(0);

    await r().del("foo");

    await expect(async () => {
      await r().zadd("foo", ["bar"]);
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().zadd("foo", ["bar", "qux", "zap"]);
    }).rejects.toThrow(CommandError);

    expect(await r().zcard("foo")).toBe(0);
    expect(await r().zadd("foo", [1, "s1", 2, "s2"], { xx: true })).toBe(0);
    await r().zadd("foo", [1, "s1", 2, "s2"]);
    expect(await r().zadd("foo", [2, "s1", 3, "s2", 4, "s3"], { xx: true })).toBe(0);
    expect(await r().zscore("foo", "s1")).toBe(2);
    expect(await r().zscore("foo", "s2")).toBe(3);
    expect(await r().zscore("foo", "s3")).toBeNull();
    expect(await r().zcard("foo")).toBe(2);
    await r().del("foo");

    expect(await r().zcard("foo")).toBe(0);
    expect(await r().zadd("foo", [1, "s1", 2, "s2"], { nx: true })).toBe(2);
    expect(await r().zadd("foo", [2, "s1", 3, "s2", 4, "s3"], { nx: true })).toBe(1);
    expect(await r().zscore("foo", "s1")).toBe(1);
    expect(await r().zscore("foo", "s2")).toBe(2);
    expect(await r().zscore("foo", "s3")).toBe(4);
    expect(await r().zcard("foo")).toBe(3);
    await r().del("foo");

    expect(await r().zcard("foo")).toBe(0);
    expect(await r().zadd("foo", [1, "s1", 2, "s2"], { ch: true })).toBe(2);
    expect(await r().zadd("foo", [1, "s1", 3, "s2", 4, "s3"], { ch: true })).toBe(2);
    expect(await r().zcard("foo")).toBe(3);
    await r().del("foo");

    expect(await r().zadd("foo", [1, "s1"], { incr: true })).toBe(1.0);
    expect(await r().zadd("foo", [10, "s1"], { incr: true })).toBe(11.0);
    expect(await r().zadd("bar", ["-inf", "s1"], { incr: true })).toEqual(-Infinity);
    expect(await r().zadd("bar", ["+inf", "s2"], { incr: true })).toEqual(Infinity);
    await expect(async () => {
      await r().zadd("foo", [1, "s1", 2, "s2"], { incr: true });
    }).rejects.toThrow(CommandError);
    await r().del("foo");
    await r().del("bar");

    await expect(async () => {
      await r().zadd("foo", [1, "s1"], { xx: true, nx: true });
    }).rejects.toThrow(CommandError);
  });

  it("variadic zadd keywords", () =>
    t.targetVersion("6.2", async () => {
      await r().zadd("foo", 2, "s1");

      expect(await r().zadd("foo", [3, "s1", 2, "s2"], { lt: true, ch: true })).toBe(1);
      expect(await r().zscore("foo", "s1")).toBe(2.0);

      expect(await r().zadd("foo", [1, "s1"], { lt: true, ch: true })).toBe(1);

      await r().del("foo");

      await r().zadd("foo", 2, "s1");

      expect(await r().zadd("foo", [1, "s1", 2, "s2"], { gt: true, ch: true })).toBe(1);
      expect(await r().zscore("foo", "s1")).toBe(2.0);

      expect(await r().zadd("foo", [3, "s1"], { gt: true, ch: true })).toBe(1);

      await r().del("foo");
    }));

  it("zrem", async () => {
    await r().zadd("foo", 1, "s1");
    await r().zadd("foo", 2, "s2");

    expect(await r().zcard("foo")).toBe(2);
    expect(await r().zrem("foo", "s1")).toBe(true);
    expect(await r().zrem("foo", "s1")).toBe(false);
    expect(await r().zcard("foo")).toBe(1);
  });

  it("variadic zrem", async () => {
    await r().zadd("foo", 1, "s1");
    await r().zadd("foo", 2, "s2");
    await r().zadd("foo", 3, "s3");

    expect(await r().zcard("foo")).toBe(3);

    expect(await r().zrem("foo", [])).toBe(0);
    expect(await r().zcard("foo")).toBe(3);

    expect(await r().zrem("foo", ["s1", "aaa"])).toBe(1);
    expect(await r().zcard("foo")).toBe(2);

    expect(await r().zrem("foo", ["bbb", "ccc", "ddd"])).toBe(0);
    expect(await r().zcard("foo")).toBe(2);

    expect(await r().zrem("foo", ["eee", "s3"])).toBe(1);
    expect(await r().zcard("foo")).toBe(1);
  });

  it("zincrby", async () => {
    let rv = await r().zincrby("foo", 1, "s1");
    expect(rv).toBe(1.0);

    rv = await r().zincrby("foo", 10, "s1");
    expect(rv).toBe(11.0);

    rv = await r().zincrby("bar", "-inf", "s1");
    expect(rv).toEqual(-Infinity);

    rv = await r().zincrby("bar", "+inf", "s2");
    expect(rv).toEqual(Infinity);
  });

  it("zrank", async () => {
    await r().zadd("foo", 1, "s1");
    await r().zadd("foo", 2, "s2");
    await r().zadd("foo", 3, "s3");

    expect(await r().zrank("foo", "s3")).toBe(2);
    await t.targetVersion("7.2", async () => {
      expect(await r().zrank("foo", "s3", { withScore: true })).toEqual([2, 3]);
      expect(await r().zrank("foo", "s3", { withscore: true })).toEqual([2, 3]);
    });
  });

  it("zrevrank", async () => {
    await r().zadd("foo", 1, "s1");
    await r().zadd("foo", 2, "s2");
    await r().zadd("foo", 3, "s3");

    expect(await r().zrevrank("foo", "s3")).toBe(0);
    await t.targetVersion("7.2", async () => {
      expect(await r().zrevrank("foo", "s3", { withScore: true })).toEqual([0, 3]);
      expect(await r().zrevrank("foo", "s3", { withscore: true })).toEqual([0, 3]);
    });
  });

  it("zrank with score for a missing member", () =>
    t.targetVersion("7.2", async () => {
      await r().zadd("foo", 1, "s1");

      expect(await r().zrank("foo", "nope")).toBeNull();
      expect(await r().zrank("foo", "nope", { withScore: true })).toBeNull();
      expect(await r().zrank("missing", "s1", { withScore: true })).toBeNull();
    }));

  it("zrevrank with score for a missing member", () =>
    t.targetVersion("7.2", async () => {
      await r().zadd("foo", 1, "s1");

      expect(await r().zrevrank("foo", "nope")).toBeNull();
      expect(await r().zrevrank("foo", "nope", { withScore: true })).toBeNull();
      expect(await r().zrevrank("missing", "s1", { withScore: true })).toBeNull();
    }));

  it("zrange", async () => {
    await r().zadd("foo", 1, "s1");
    await r().zadd("foo", 2, "s2");
    await r().zadd("foo", 3, "s3");

    expect(await r().zrange("foo", 0, 1)).toEqual(["s1", "s2"]);
    expect(await r().zrange("foo", 0, 1, { withScores: true })).toEqual([
      ["s1", 1.0],
      ["s2", 2.0],
    ]);
    expect(await r().zrange("foo", 0, 1, { withscores: true })).toEqual([
      ["s1", 1.0],
      ["s2", 2.0],
    ]);

    await r().zadd("bar", "-inf", "s1");
    await r().zadd("bar", "+inf", "s2");
    expect(await r().zrange("bar", 0, 1, { withScores: true })).toEqual([
      ["s1", -Infinity],
      ["s2", Infinity],
    ]);
    expect(await r().zrange("bar", 0, 1, { withscores: true })).toEqual([
      ["s1", -Infinity],
      ["s2", Infinity],
    ]);
  });

  it("zrange with byscore", () =>
    t.targetVersion("6.2", async () => {
      await r().zadd("foo", 1, "s1");
      await r().zadd("foo", 2, "s2");
      await r().zadd("foo", 3, "s3");

      expect(await r().zrange("foo", 2, 3, { byscore: true })).toEqual(["s2", "s3"]);
      expect(await r().zrange("foo", 2, 1, { byscore: true, rev: true })).toEqual(["s2", "s1"]);
    }));

  it("zrange with bylex", () =>
    t.targetVersion("6.2", async () => {
      await r().zadd("foo", 0, "aaren");
      await r().zadd("foo", 0, "abagael");
      await r().zadd("foo", 0, "abby");
      await r().zadd("foo", 0, "abbygail");

      expect(
        await r().zrange("foo", "[a", Uint8Array.from([91, 97, 255]), { bylex: true }),
      ).toEqual(["aaren", "abagael", "abby", "abbygail"]);
      expect(
        await r().zrange("foo", "[a", Uint8Array.from([91, 97, 255]), {
          bylex: true,
          limit: [0, 2],
        }),
      ).toEqual(["aaren", "abagael"]);
      expect(
        await r().zrange("foo", "(abb", Uint8Array.from([40, 97, 98, 98, 255]), { bylex: true }),
      ).toEqual(["abby", "abbygail"]);
      expect(
        await r().zrange("foo", "(abby", Uint8Array.from([40, 97, 98, 98, 121, 255]), {
          bylex: true,
        }),
      ).toEqual(["abbygail"]);
    }));

  if (!overriddenTests.includes("zrangestore"))
    it("zrangestore", () =>
      t.targetVersion("6.2", async () => {
        await r().zadd("foo", 1, "s1");
        await r().zadd("foo", 2, "s2");
        await r().zadd("foo", 3, "s3");

        expect(await r().zrangestore("bar", "foo", 0, 1)).toBe(2);
        expect(await r().zrange("bar", 0, -1)).toEqual(["s1", "s2"]);

        expect(await r().zrangestore("baz", "foo", 2, 3, { byScore: true })).toBe(2);
        expect(await r().zrange("baz", 0, -1)).toEqual(["s2", "s3"]);
      }));

  it("zrevrange", async () => {
    await r().zadd("foo", 1, "s1");
    await r().zadd("foo", 2, "s2");
    await r().zadd("foo", 3, "s3");

    expect(await r().zrevrange("foo", 0, 1)).toEqual(["s3", "s2"]);
    expect(await r().zrevrange("foo", 0, 1, { withScores: true })).toEqual([
      ["s3", 3.0],
      ["s2", 2.0],
    ]);
    expect(await r().zrevrange("foo", 0, 1, { withscores: true })).toEqual([
      ["s3", 3.0],
      ["s2", 2.0],
    ]);

    await r().zadd("bar", "-inf", "s1");
    await r().zadd("bar", "+inf", "s2");
    expect(await r().zrevrange("bar", 0, 1, { withScores: true })).toEqual([
      ["s2", Infinity],
      ["s1", -Infinity],
    ]);
    expect(await r().zrevrange("bar", 0, 1, { withscores: true })).toEqual([
      ["s2", Infinity],
      ["s1", -Infinity],
    ]);
  });

  it("zrangebyscore", async () => {
    await r().zadd("foo", 1, "s1");
    await r().zadd("foo", 2, "s2");
    await r().zadd("foo", 3, "s3");

    expect(await r().zrangebyscore("foo", 2, 3)).toEqual(["s2", "s3"]);
  });

  it("zrevrangebyscore", async () => {
    await r().zadd("foo", 1, "s1");
    await r().zadd("foo", 2, "s2");
    await r().zadd("foo", 3, "s3");

    expect(await r().zrevrangebyscore("foo", 3, 2)).toEqual(["s3", "s2"]);
  });

  it("zrangebyscore with limit", async () => {
    await r().zadd("foo", 1, "s1");
    await r().zadd("foo", 2, "s2");
    await r().zadd("foo", 3, "s3");
    await r().zadd("foo", 4, "s4");

    expect(await r().zrangebyscore("foo", 2, 4, { limit: [0, 1] })).toEqual(["s2"]);
    expect(await r().zrangebyscore("foo", 2, 4, { limit: [1, 1] })).toEqual(["s3"]);
    expect(await r().zrangebyscore("foo", 2, 4, { limit: [1, 2] })).toEqual(["s3", "s4"]);
  });

  it("zrevrangebyscore with limit", async () => {
    await r().zadd("foo", 1, "s1");
    await r().zadd("foo", 2, "s2");
    await r().zadd("foo", 3, "s3");
    await r().zadd("foo", 4, "s4");

    expect(await r().zrevrangebyscore("foo", 4, 2, { limit: [0, 1] })).toEqual(["s4"]);
    expect(await r().zrevrangebyscore("foo", 4, 2, { limit: [1, 1] })).toEqual(["s3"]);
    expect(await r().zrevrangebyscore("foo", 4, 2, { limit: [1, 2] })).toEqual(["s3", "s2"]);
  });

  it("zrangebyscore with withscores", async () => {
    await r().zadd("foo", 1, "s1");
    await r().zadd("foo", 2, "s2");
    await r().zadd("foo", 3, "s3");
    await r().zadd("foo", 4, "s4");

    expect(await r().zrangebyscore("foo", 2, 4, { limit: [0, 1], withScores: true })).toEqual([
      ["s2", 2.0],
    ]);
    expect(await r().zrangebyscore("foo", 2, 4, { limit: [1, 1], withScores: true })).toEqual([
      ["s3", 3.0],
    ]);
    expect(await r().zrangebyscore("foo", 2, 4, { limit: [0, 1], withscores: true })).toEqual([
      ["s2", 2.0],
    ]);
    expect(await r().zrangebyscore("foo", 2, 4, { limit: [1, 1], withscores: true })).toEqual([
      ["s3", 3.0],
    ]);

    await r().zadd("bar", "-inf", "s1");
    await r().zadd("bar", "+inf", "s2");
    expect(
      await r().zrangebyscore("bar", -Infinity, Infinity, { limit: [0, 1], withScores: true }),
    ).toEqual([["s1", -Infinity]]);
    expect(
      await r().zrangebyscore("bar", -Infinity, Infinity, { limit: [1, 1], withScores: true }),
    ).toEqual([["s2", Infinity]]);
    expect(
      await r().zrangebyscore("bar", -Infinity, Infinity, { limit: [0, 1], withscores: true }),
    ).toEqual([["s1", -Infinity]]);
    expect(
      await r().zrangebyscore("bar", -Infinity, Infinity, { limit: [1, 1], withscores: true }),
    ).toEqual([["s2", Infinity]]);
  });

  it("zrevrangebyscore with withscores", async () => {
    await r().zadd("foo", 1, "s1");
    await r().zadd("foo", 2, "s2");
    await r().zadd("foo", 3, "s3");
    await r().zadd("foo", 4, "s4");

    expect(await r().zrevrangebyscore("foo", 4, 2, { limit: [0, 1], withScores: true })).toEqual([
      ["s4", 4.0],
    ]);
    expect(await r().zrevrangebyscore("foo", 4, 2, { limit: [1, 1], withScores: true })).toEqual([
      ["s3", 3.0],
    ]);
    expect(await r().zrevrangebyscore("foo", 4, 2, { limit: [0, 1], withscores: true })).toEqual([
      ["s4", 4.0],
    ]);
    expect(await r().zrevrangebyscore("foo", 4, 2, { limit: [1, 1], withscores: true })).toEqual([
      ["s3", 3.0],
    ]);

    await r().zadd("bar", "-inf", "s1");
    await r().zadd("bar", "+inf", "s2");
    expect(
      await r().zrevrangebyscore("bar", Infinity, -Infinity, { limit: [0, 1], withScores: true }),
    ).toEqual([["s2", Infinity]]);
    expect(
      await r().zrevrangebyscore("bar", Infinity, -Infinity, { limit: [1, 1], withScores: true }),
    ).toEqual([["s1", -Infinity]]);
    expect(
      await r().zrevrangebyscore("bar", Infinity, -Infinity, { limit: [0, 1], withscores: true }),
    ).toEqual([["s2", Infinity]]);
    expect(
      await r().zrevrangebyscore("bar", Infinity, -Infinity, { limit: [1, 1], withscores: true }),
    ).toEqual([["s1", -Infinity]]);
  });

  it("zcard", async () => {
    expect(await r().zcard("foo")).toBe(0);

    await r().zadd("foo", 1, "s1");

    expect(await r().zcard("foo")).toBe(1);
  });

  it("zscore", async () => {
    await r().zadd("foo", 1, "s1");

    expect(await r().zscore("foo", "s1")).toBe(1.0);

    expect(await r().zscore("foo", "s2")).toBeNull();
    expect(await r().zscore("bar", "s1")).toBeNull();

    await r().zadd("bar", "-inf", "s1");
    await r().zadd("bar", "+inf", "s2");
    expect(await r().zscore("bar", "s1")).toEqual(-Infinity);
    expect(await r().zscore("bar", "s2")).toEqual(Infinity);
  });

  it("zmscore", () =>
    t.targetVersion("6.2", async () => {
      await r().zadd("foo", 1, "s1");

      expect(await r().zmscore("foo", "s1")).toEqual([1.0]);
      expect(await r().zmscore("foo", "s2")).toEqual([null]);

      await r().zadd("foo", "-inf", "s2");
      await r().zadd("foo", "+inf", "s3");
      expect(await r().zmscore("foo", "s1", "s4")).toEqual([1.0, null]);
      expect(await r().zmscore("foo", "s2", "s3")).toEqual([-Infinity, Infinity]);
    }));

  it("zrandmember", () =>
    t.targetVersion("6.2", async () => {
      expect(await r().zrandmember("foo")).toBeNull();

      await r().zadd("foo", 1.0, "s1");
      await r().zrem("foo", "s1");
      expect(await r().zrandmember("foo")).toBeNull();
      expect(await r().zrandmember("foo", 1)).toEqual([]);

      await r().zadd("foo", 1.0, "s1");
      await r().zadd("foo", 2.0, "s2");
      await r().zadd("foo", 3.0, "s3");

      for (let i = 0; i < 3; i++) {
        expect(["s1", "s2", "s3"].includes((await r().zrandmember("foo")) as string)).toBeTruthy();
      }

      expect(((await r().zrandmember("foo", 2)) as string[]).length).toBe(2);
      expect(((await r().zrandmember("foo", 4)) as string[]).length).toBe(3);
      expect(((await r().zrandmember("foo", -5)) as string[]).length).toBe(5);

      for (const [member, score] of (await r().zrandmember("foo", 2, { withScores: true })) as [
        string,
        number,
      ][]) {
        expect(["s1", "s2", "s3"].includes(member)).toBeTruthy();
        expect(score).toBeTypeOf("number");
      }
    }));

  it("zremrangebyrank", async () => {
    await r().zadd("foo", 10, "s1");
    await r().zadd("foo", 20, "s2");
    await r().zadd("foo", 30, "s3");
    await r().zadd("foo", 40, "s4");

    expect(await r().zremrangebyrank("foo", 1, 3)).toBe(3);
    expect(await r().zrange("foo", 0, -1)).toEqual(["s1"]);
  });

  it("zremrangebyscore", async () => {
    await r().zadd("foo", 1, "s1");
    await r().zadd("foo", 2, "s2");
    await r().zadd("foo", 3, "s3");
    await r().zadd("foo", 4, "s4");

    expect(await r().zremrangebyscore("foo", 2, 4)).toBe(3);
    expect(await r().zrange("foo", 0, -1)).toEqual(["s1"]);
  });

  if (!overriddenTests.includes("zpopmax"))
    it("zpopmax", async () => {
      await r().zadd("foo", ["0", "a", "1", "b", "2", "c", "3", "d"]);
      expect(await r().zpopmax("foo")).toEqual(["d", 3.0]);
      expect(await r().zpopmax("foo", 2)).toEqual([
        ["c", 2.0],
        ["b", 1.0],
      ]);
      expect(await r().zrange("foo", 0, -1, { withScores: true })).toEqual([["a", 0.0]]);
    });

  if (!overriddenTests.includes("zpopmin"))
    it("zpopmin", async () => {
      await r().zadd("foo", ["0", "a", "1", "b", "2", "c", "3", "d"]);
      expect(await r().zpopmin("foo")).toEqual(["a", 0.0]);
      expect(await r().zpopmin("foo", 2)).toEqual([
        ["b", 1.0],
        ["c", 2.0],
      ]);
      expect(await r().zrange("foo", 0, -1, { withScores: true })).toEqual([["d", 3.0]]);
    });

  it("bzmpop", () =>
    t.targetVersion("7.0", async () => {
      expect(await r().bzmpop(1.0, "{1}foo")).toBeNull();

      await r().zadd("{1}foo", ["0", "a", "1", "b", "2", "c", "3", "d"]);
      expect(await r().bzmpop(1.0, "{1}foo")).toEqual(["{1}foo", [["a", 0.0]]]);
      expect(await r().bzmpop(1.0, "{1}foo", { count: 4 })).toEqual([
        "{1}foo",
        [
          ["b", 1.0],
          ["c", 2.0],
          ["d", 3.0],
        ],
      ]);

      await r().zadd("{1}foo", ["0", "a", "1", "b", "2", "c", "3", "d"]);
      await r().zadd("{1}foo2", ["0", "a", "1", "b", "2", "c", "3", "d"]);
      expect(await r().bzmpop(1.0, "{1}foo", "{1}foo2", { modifier: "MAX" })).toEqual([
        "{1}foo",
        [["d", 3.0]],
      ]);
    }));

  it("zmpop", () =>
    t.targetVersion("7.0", async () => {
      expect(await r().zmpop("{1}foo")).toBeNull();

      await r().zadd("{1}foo", ["0", "a", "1", "b", "2", "c", "3", "d"]);
      expect(await r().zmpop("{1}foo")).toEqual(["{1}foo", [["a", 0.0]]]);
      expect(await r().zmpop("{1}foo", { count: 4 })).toEqual([
        "{1}foo",
        [
          ["b", 1.0],
          ["c", 2.0],
          ["d", 3.0],
        ],
      ]);

      await r().zadd("{1}foo", ["0", "a", "1", "b", "2", "c", "3", "d"]);
      await r().zadd("{1}foo2", ["0", "a", "1", "b", "2", "c", "3", "d"]);
      expect(await r().zmpop("{1}foo", "{1}foo2", { modifier: "MAX" })).toEqual([
        "{1}foo",
        [["d", 3.0]],
      ]);
    }));

  it("zmove", () =>
    t.targetVersion("8.11.242", async () => {
      expect(await r().zmove("{1}foo", "{1}bar")).toBeNull();

      await r().zadd("{1}foo", ["-1", "a", "1", "b", "2", "c", "3", "d", "4", "e"]);

      expect(await r().zmove("{1}foo", "{1}bar")).toEqual([["a", -1.0]]);

      expect(await r().zmove("{1}foo", "{1}bar", { modifier: "MAX", count: 2 })).toEqual([
        ["e", 4.0],
        ["d", 3.0],
      ]);
      expect(await r().zrange("{1}foo", 0, -1)).toEqual(["b", "c"]);

      expect(await r().zrange("{1}bar", 0, -1, { withScores: true })).toEqual([
        ["a", -1.0],
        ["d", 3.0],
        ["e", 4.0],
      ]);

      expect(await r().zmove("{1}foo", "{1}foo")).toBeNull();
      expect(await r().zrange("{1}foo", 0, -1)).toEqual(["b", "c"]);

      expect(await r().zmove("{1}foo", "{1}bar", { count: 10 })).toEqual([
        ["b", 1.0],
        ["c", 2.0],
      ]);
      expect(await r().exists("{1}foo")).toBe(0);
    }));

  it("zmove byscore", () =>
    t.targetVersion("8.11.242", async () => {
      await r().zadd("{1}foo", ["1", "a", "2", "b", "3", "c", "4", "d", "5", "e", "inf", "f"]);

      expect(await r().zmove("{1}foo", "{1}bar", { byscore: ["(1", 3] })).toEqual([
        ["b", 2.0],
        ["c", 3.0],
      ]);

      expect(await r().zmove("{1}foo", "{1}bar", { byscore: ["-inf", "+inf"], count: 1 })).toEqual([
        ["a", 1.0],
      ]);
      expect(await r().zmove("{1}foo", "{1}bar", { byscore: [4, "+inf"] })).toEqual([
        ["d", 4.0],
        ["e", 5.0],
        ["f", Infinity],
      ]);
      expect(await r().exists("{1}foo")).toBe(0);

      await r().zadd("{1}foo", 1, "a");
      expect(await r().zmove("{1}foo", "{1}bar", { byscore: [5, 10] })).toBeNull();
      expect(await r().zrange("{1}foo", 0, -1)).toEqual(["a"]);
    }));

  it("zmove argument errors", () =>
    t.targetVersion("8.11.242", async () => {
      await expect(async () => {
        await r().zmove("{1}foo", "{1}bar", { modifier: "MID" });
      }).rejects.toThrow(ArgumentError);
      await expect(async () => {
        await r().zmove("{1}foo", "{1}bar", { modifier: "MIN", byscore: [1, 2] });
      }).rejects.toThrow(ArgumentError);

      await r().zadd("{1}foo", 1, "a");
      await expect(async () => {
        await r().zmove("{1}foo", "{1}bar", { count: 0 });
      }).rejects.toThrow(CommandError);
      await expect(async () => {
        await r().zmove("{1}foo", "{1}bar", { byscore: ["nan", 2] });
      }).rejects.toThrow(CommandError);

      await r().set("{1}str", "x");
      await expect(async () => {
        await r().zmove("{1}foo", "{1}str");
      }).rejects.toThrow(CommandError);
      expect(await r().zrange("{1}foo", 0, -1)).toEqual(["a"]);
    }));

  it("zmovemember", () =>
    t.targetVersion("8.11.242", async () => {
      await r().zadd("{1}foo", ["-1", "a", "1", "b", "2", "c", "3", "d"]);

      expect(await r().zmovemember("{1}foo", "{1}bar", "b")).toEqual([["b", 1.0]]);

      expect(
        await r().zmovemember("{1}foo", "{1}bar", ["missing", "d", "a", "d", "missing"]),
      ).toEqual([
        ["d", 3.0],
        ["a", -1.0],
      ]);
      expect(await r().zrange("{1}bar", 0, -1, { withScores: true })).toEqual([
        ["a", -1.0],
        ["b", 1.0],
        ["d", 3.0],
      ]);
      expect(await r().zrange("{1}foo", 0, -1)).toEqual(["c"]);

      expect(await r().zmovemember("{1}foo", "{1}bar", "missing")).toBeNull();
      expect(await r().zmovemember("{1}foo", "{1}foo", "c")).toBeNull();
      expect(await r().zrange("{1}foo", 0, -1)).toEqual(["c"]);

      expect(await r().zmovemember("{1}foo", "{1}bar", ["c"])).toEqual([["c", 2.0]]);
      expect(await r().exists("{1}foo")).toBe(0);
    }));

  it("zmovemember nx xx", () =>
    t.targetVersion("8.11.242", async () => {
      await r().zadd("{1}foo", ["1", "a", "2", "b", "3", "c"]);
      await r().zadd("{1}bar", ["9", "b"]);

      expect(await r().zmovemember("{1}foo", "{1}bar", ["a", "b"], { nx: true })).toEqual([
        ["a", 1.0],
      ]);

      expect(await r().zmovemember("{1}foo", "{1}bar", ["b", "c"], { xx: true })).toEqual([
        ["b", 2.0],
      ]);
      expect(await r().zrange("{1}foo", 0, -1)).toEqual(["c"]);
      expect(await r().zrange("{1}bar", 0, -1, { withScores: true })).toEqual([
        ["a", 1.0],
        ["b", 2.0],
      ]);

      expect(await r().zmovemember("{1}foo", "{1}bar", "c", { xx: true })).toBeNull();
      await expect(async () => {
        await r().zmovemember("{1}foo", "{1}bar", "c", { nx: true, xx: true });
      }).rejects.toThrow(ArgumentError);
    }));

  if (!overriddenTests.includes("zremrangebylex"))
    it("zremrangebylex", async () => {
      await r().zadd("foo", ["0", "a", "0", "b", "0", "c", "0", "d", "0", "e", "0", "f", "0", "g"]);
      expect(
        await (
          r() as Redis & { zremrangebylex(...args: unknown[]): Promise<number> }
        ).zremrangebylex("foo", "(b", "[g"),
      ).toBe(5);
    });

  if (!overriddenTests.includes("zlexcount"))
    it("zlexcount", async () => {
      await r().zadd("foo", 0, "aaren");
      await r().zadd("foo", 0, "abagael");
      await r().zadd("foo", 0, "abby");
      await r().zadd("foo", 0, "abbygail");

      expect(await r().zlexcount("foo", "[a", Uint8Array.from([91, 97, 255]))).toBe(4);
      expect(await r().zlexcount("foo", "[aa", Uint8Array.from([91, 97, 98, 255]))).toBe(4);
      expect(await r().zlexcount("foo", "(aaren", Uint8Array.from([91, 97, 98, 255]))).toBe(3);
      expect(await r().zlexcount("foo", "[aba", "(abbygail")).toBe(2);
      expect(await r().zlexcount("foo", "(aaren", "(abby")).toBe(1);
    });

  if (!overriddenTests.includes("zrangebylex"))
    it("zrangebylex", async () => {
      await r().zadd("foo", 0, "aaren");
      await r().zadd("foo", 0, "abagael");
      await r().zadd("foo", 0, "abby");
      await r().zadd("foo", 0, "abbygail");

      expect(await r().zrangebylex("foo", "[a", Uint8Array.from([91, 97, 255]))).toEqual([
        "aaren",
        "abagael",
        "abby",
        "abbygail",
      ]);
      expect(
        await r().zrangebylex("foo", "[a", Uint8Array.from([91, 97, 255]), { limit: [0, 2] }),
      ).toEqual(["aaren", "abagael"]);
      expect(await r().zrangebylex("foo", "(abb", Uint8Array.from([40, 97, 98, 98, 255]))).toEqual([
        "abby",
        "abbygail",
      ]);
      expect(
        await r().zrangebylex("foo", "(abby", Uint8Array.from([40, 97, 98, 98, 121, 255])),
      ).toEqual(["abbygail"]);
    });

  if (!overriddenTests.includes("zrevrangebylex"))
    it("zrevrangebylex", async () => {
      await r().zadd("foo", 0, "aaren");
      await r().zadd("foo", 0, "abagael");
      await r().zadd("foo", 0, "abby");
      await r().zadd("foo", 0, "abbygail");

      expect(await r().zrevrangebylex("foo", Uint8Array.from([91, 97, 255]), "[a")).toEqual([
        "abbygail",
        "abby",
        "abagael",
        "aaren",
      ]);
      expect(
        await r().zrevrangebylex("foo", Uint8Array.from([91, 97, 255]), "[a", { limit: [0, 2] }),
      ).toEqual(["abbygail", "abby"]);
      expect(
        await r().zrevrangebylex("foo", Uint8Array.from([40, 97, 98, 98, 255]), "(abb"),
      ).toEqual(["abbygail", "abby"]);
      expect(
        await r().zrevrangebylex("foo", Uint8Array.from([40, 97, 98, 98, 121, 255]), "(abby"),
      ).toEqual(["abbygail"]);
    });

  it("zcount", async () => {
    await r().zadd("foo", 1, "s1");
    await r().zadd("foo", 2, "s2");
    await r().zadd("foo", 3, "s3");

    expect(await r().zcount("foo", 2, 3)).toBe(2);
  });

  if (!overriddenTests.includes("zunion"))
    it("zunion", () =>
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
      }));

  if (!overriddenTests.includes("zunion with weights"))
    it("zunion with weights", () =>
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
      }));

  if (!overriddenTests.includes("zunion with aggregate"))
    it("zunion with aggregate", () =>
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
      }));

  if (!overriddenTests.includes("zunionstore"))
    it("zunionstore", async () => {
      await r().zadd("foo", 1, "s1");
      await r().zadd("bar", 2, "s2");
      await r().zadd("foo", 3, "s3");
      await r().zadd("bar", 4, "s4");

      expect(await r().zunionstore("foobar", ["foo", "bar"])).toBe(4);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s1", "s2", "s3", "s4"]);
    });

  if (!overriddenTests.includes("zunionstore with weights"))
    it("zunionstore with weights", async () => {
      await r().zadd("foo", 1, "s1");
      await r().zadd("foo", 3, "s3");
      await r().zadd("bar", 20, "s2");
      await r().zadd("bar", 40, "s4");

      expect(await r().zunionstore("foobar", ["foo", "bar"])).toBe(4);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s1", "s3", "s2", "s4"]);

      expect(await r().zunionstore("foobar", ["foo", "bar"], { weights: [10, 1] })).toBe(4);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s1", "s2", "s3", "s4"]);
    });

  if (!overriddenTests.includes("zunionstore with aggregate"))
    it("zunionstore with aggregate", async () => {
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
    });

  it("zunionstore expand", async () => {
    await r().zadd("{1}foo", ["0", "a", "1", "b", "2", "c"]);
    await r().zadd("{1}bar", ["0", "c", "1", "d", "2", "e"]);
    expect(await r().zunionstore("{1}baz", ["{1}foo", "{1}bar"])).toBe(5);
  });

  it("zunion with count aggregate", () =>
    t.targetVersion("8.8", async () => {
      await r().zadd("{1}foo", [
        [1, "m1"],
        [2, "m2"],
        [3, "m3"],
      ]);
      await r().zadd("{1}bar", [
        [1, "m1"],
        [2, "m2"],
      ]);

      const expected = [
        ["m3", 1.0],
        ["m1", 2.0],
        ["m2", 2.0],
      ];

      expect(
        await r().zunion("{1}foo", "{1}bar", { aggregate: "count", withScores: true }),
      ).toEqual(expected);
    }));

  it("zunionstore with count aggregate", () =>
    t.targetVersion("8.8", async () => {
      await r().zadd("{1}foo", [
        [1, "m1"],
        [2, "m2"],
        [3, "m3"],
      ]);
      await r().zadd("{1}bar", [
        [1, "m1"],
        [2, "m2"],
      ]);

      expect(await r().zunionstore("{1}baz", ["{1}foo", "{1}bar"], { aggregate: "count" })).toBe(3);
      expect(await r().zrange("{1}baz", 0, -1, { withScores: true })).toEqual([
        ["m3", 1.0],
        ["m1", 2.0],
        ["m2", 2.0],
      ]);
    }));

  it("zintercard", () =>
    t.targetVersion("7.0.0", async () => {
      await r().zadd("{1}foo", [
        [1, "m1"],
        [2, "m2"],
        [3, "m3"],
        [4, "m4"],
      ]);
      await r().zadd("{1}bar", [
        [1, "m2"],
        [2, "m3"],
        [3, "m4"],
        [4, "m5"],
      ]);
      await r().zadd("{1}baz", [
        [1, "m3"],
        [2, "m4"],
        [3, "m6"],
      ]);

      expect(await r().zintercard("{1}foo", "{1}bar")).toBe(3);
      expect(await r().zintercard("{1}foo", "{1}bar", "{1}baz")).toBe(2);
    }));

  it("zintercard with single key", () =>
    t.targetVersion("7.0.0", async () => {
      await r().zadd("{1}foo", [
        [1, "m1"],
        [2, "m2"],
        [3, "m3"],
      ]);

      expect(await r().zintercard("{1}foo")).toBe(3);
      expect(await r().zintercard("{1}nonexistent")).toBe(0);
    }));

  it("zintercard with missing key", () =>
    t.targetVersion("7.0.0", async () => {
      await r().zadd("{1}foo", [
        [1, "m1"],
        [2, "m2"],
        [3, "m3"],
      ]);

      expect(await r().zintercard("{1}foo", "{1}nonexistent")).toBe(0);
    }));

  it("variadic zintercard expand", () =>
    t.targetVersion("7.0.0", async () => {
      await r().zadd("{1}foo", [
        [1, "m1"],
        [2, "m2"],
        [3, "m3"],
      ]);
      await r().zadd("{1}bar", [
        [1, "m2"],
        [2, "m3"],
      ]);

      expect(await r().zintercard(["{1}foo", "{1}bar"])).toBe(2);
    }));

  it("zintercard with limit", () =>
    t.targetVersion("7.0.0", async () => {
      await r().zadd("{1}foo", [
        [1, "m1"],
        [2, "m2"],
        [3, "m3"],
        [4, "m4"],
      ]);
      await r().zadd("{1}bar", [
        [1, "m2"],
        [2, "m3"],
        [3, "m4"],
      ]);

      expect(await r().zintercard("{1}foo", "{1}bar", { limit: 1 })).toBe(1);
      expect(await r().zintercard("{1}foo", "{1}bar", { limit: 0 })).toBe(3);
      expect(await r().zintercard("{1}foo", "{1}bar", { limit: 10 })).toBe(3);
    }));

  it("zinter with count aggregate", () =>
    t.targetVersion("8.8", async () => {
      await r().zadd("{1}foo", [
        [1, "m1"],
        [2, "m2"],
        [3, "m3"],
      ]);
      await r().zadd("{1}bar", [
        [1, "m1"],
        [2, "m2"],
      ]);

      expect(
        await r().zinter("{1}foo", "{1}bar", { aggregate: "count", withScores: true }),
      ).toEqual([
        ["m1", 2.0],
        ["m2", 2.0],
      ]);
    }));

  it("zinterstore with count aggregate", () =>
    t.targetVersion("8.8", async () => {
      await r().zadd("{1}foo", [
        [1, "m1"],
        [2, "m2"],
        [3, "m3"],
      ]);
      await r().zadd("{1}bar", [
        [1, "m1"],
        [2, "m2"],
      ]);

      expect(await r().zinterstore("{1}baz", ["{1}foo", "{1}bar"], { aggregate: "count" })).toBe(2);
      expect(await r().zrange("{1}baz", 0, -1, { withScores: true })).toEqual([
        ["m1", 2.0],
        ["m2", 2.0],
      ]);
    }));

  if (!overriddenTests.includes("zdiff"))
    it("zdiff", () =>
      t.targetVersion("6.2", async () => {
        await r().zadd("foo", 1, "s1");
        await r().zadd("foo", 2, "s2");
        await r().zadd("bar", 3, "s1");
        await r().zadd("bar", 5, "s3");

        expect(await r().zdiff("foo", "foo")).toEqual([]);
        expect(await r().zdiff("foo")).toEqual(["s1", "s2"]);

        expect(await r().zdiff("foo", "bar")).toEqual(["s2"]);
        expect(await r().zdiff("foo", "bar", { withScores: true })).toEqual([["s2", 2.0]]);
      }));

  if (!overriddenTests.includes("zdiffstore"))
    it("zdiffstore", () =>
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
      }));

  if (!overriddenTests.includes("zinter"))
    it("zinter", () =>
      t.targetVersion("6.2", async () => {
        await r().zadd("foo", 1, "s1");
        await r().zadd("bar", 2, "s1");
        await r().zadd("foo", 3, "s3");
        await r().zadd("bar", 4, "s4");

        expect(await r().zinter("foo", "bar")).toEqual(["s1"]);
        expect(await r().zinter("foo", "bar", { withScores: true })).toEqual([["s1", 3.0]]);
      }));

  if (!overriddenTests.includes("zinter with weights"))
    it("zinter with weights", () =>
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
      }));

  if (!overriddenTests.includes("zinter with aggregate"))
    it("zinter with aggregate", () =>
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
      }));

  if (!overriddenTests.includes("zinterstore"))
    it("zinterstore", async () => {
      await r().zadd("foo", 1, "s1");
      await r().zadd("bar", 2, "s1");
      await r().zadd("foo", 3, "s3");
      await r().zadd("bar", 4, "s4");

      expect(await r().zinterstore("foobar", ["foo", "bar"])).toBe(1);
      expect(await r().zrange("foobar", 0, -1)).toEqual(["s1"]);
    });

  if (!overriddenTests.includes("zinterstore with weights"))
    it("zinterstore with weights", async () => {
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
    });

  if (!overriddenTests.includes("zinterstore with aggregate"))
    it("zinterstore with aggregate", async () => {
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
    });

  it("zinterstore expand", async () => {
    await r().zadd("{1}foo", ["0", "s1", "1", "s2", "2", "s3"]);
    await r().zadd("{1}bar", ["0", "s3", "1", "s4", "2", "s5"]);
    expect(await r().zinterstore("{1}baz", ["{1}foo", "{1}bar"], { weights: [2.0, 3.0] })).toBe(1);
  });

  if (!overriddenTests.includes("zscan"))
    it("zscan", async () => {
      await r().zadd("foo", ["0", "a", "1", "b", "2", "c"]);
      const expected = [
        "0",
        [
          ["a", 0.0],
          ["b", 1.0],
          ["c", 2.0],
        ],
      ];
      expect(await r().zscan("foo", 0)).toEqual(expected);
    });
}
