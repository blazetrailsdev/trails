import type { Redis } from "@blazetrails/redis";
import { CommandError } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises, type Generic } from "../helper.js";
import { expect, it } from "vitest";

export function Hashes(t: Generic, overriddenTests: string[] = []): void {
  const r = () => t.r as Redis;
  it("hset and hget", async () => {
    expect(await r().hset("foo", "f1", "s1")).toBe(1);

    expect(await r().hget("foo", "f1")).toBe("s1");
  });

  it("variadic hset", async () => {
    expect(await r().hset("foo", "f1", "s1", "f2", "s2")).toBe(2);

    expect(await r().hget("foo", "f1")).toBe("s1");
    expect(await r().hget("foo", "f2")).toBe("s2");

    expect(await r().hset("bar", { f1: "s1", f2: "s2" })).toBe(2);

    expect(await r().hget("bar", "f1")).toBe("s1");
    expect(await r().hget("bar", "f2")).toBe("s2");
  });

  it("hset with empty hash", async () => {
    expect(await r().hset("foo", {})).toBe(0);
    expect(await r().isExists("foo")).toBe(false);
  });

  it("hsetnx", async () => {
    await r().hset("foo", "f1", "s1");
    await r().hsetnx("foo", "f1", "s2");

    expect(await r().hget("foo", "f1")).toBe("s1");

    await r().del("foo");
    await r().hsetnx("foo", "f1", "s2");

    expect(await r().hget("foo", "f1")).toBe("s2");
  });

  it("hdel", async () => {
    await r().hset("foo", "f1", "s1");

    expect(await r().hget("foo", "f1")).toBe("s1");

    expect(await r().hdel("foo", "f1")).toBe(1);

    expect(await r().hget("foo", "f1")).toBeNull();
  });

  it("splat hdel", async () => {
    await r().hset("foo", "f1", "s1");
    await r().hset("foo", "f2", "s2");

    expect(await r().hget("foo", "f1")).toBe("s1");
    expect(await r().hget("foo", "f2")).toBe("s2");

    expect(await r().hdel("foo", "f1", "f2")).toBe(2);

    expect(await r().hget("foo", "f1")).toBeNull();
    expect(await r().hget("foo", "f2")).toBeNull();
  });

  it("variadic hdel", async () => {
    await r().hset("foo", "f1", "s1");
    await r().hset("foo", "f2", "s2");

    expect(await r().hget("foo", "f1")).toBe("s1");
    expect(await r().hget("foo", "f2")).toBe("s2");

    expect(await r().hdel("foo", ["f1", "f2"])).toBe(2);

    expect(await r().hget("foo", "f1")).toBeNull();
    expect(await r().hget("foo", "f2")).toBeNull();
  });

  it("hgetdel", () =>
    t.targetVersion("8.0.0", async () => {
      await r().hset("foo", "f1", "s1");

      expect(await r().hgetdel("foo", "f1")).toEqual(["s1"]);
      expect(await r().hget("foo", "f1")).toBeNull();
    }));

  it("splat hgetdel", () =>
    t.targetVersion("8.0.0", async () => {
      await r().hset("foo", "f1", "s1", "f2", "s2");

      expect(await r().hgetdel("foo", "f1", "f2")).toEqual(["s1", "s2"]);

      expect(await r().hget("foo", "f1")).toBeNull();
      expect(await r().hget("foo", "f2")).toBeNull();
    }));

  it("variadic hgetdel", () =>
    t.targetVersion("8.0.0", async () => {
      await r().hset("foo", "f1", "s1", "f2", "s2");

      expect(await r().hgetdel("foo", ["f1", "f2"])).toEqual(["s1", "s2"]);

      expect(await r().hget("foo", "f1")).toBeNull();
      expect(await r().hget("foo", "f2")).toBeNull();
    }));

  it("hgetdel with a missing field", () =>
    t.targetVersion("8.0.0", async () => {
      await r().hset("foo", "f1", "s1");

      expect(await r().hgetdel("foo", "f1", "f2")).toEqual(["s1", null]);
      expect(await r().hget("foo", "f1")).toBeNull();
    }));

  it("hgetdel removes the key when the last field is deleted", () =>
    t.targetVersion("8.0.0", async () => {
      await r().hset("foo", "f1", "s1");

      await r().hgetdel("foo", "f1");

      expect(await r().isExists("foo")).toBe(false);
    }));

  it("hgetdel on a missing key", () =>
    t.targetVersion("8.0.0", async () => {
      expect(await r().hgetdel("foo", "f1", "f2")).toEqual([null, null]);
      expect(await r().isExists("foo")).toBe(false);
    }));

  it("hgetdel on the wrong type", () =>
    t.targetVersion("8.0.0", async () => {
      await r().rpush("foo", "s1");

      await expect(async () => {
        await r().hgetdel("foo", "f1");
      }).rejects.toThrow(CommandError);
    }));

  it("hgetex", () =>
    t.targetVersion("8.0.0", async () => {
      await r().hset("foo", "f1", "s1", "f2", "s2");

      expect(await r().hgetex("foo", "f1", "f2")).toEqual(["s1", "s2"]);
      expect(await r().httl("foo", "f1", "f2")).toEqual([-1, -1]);
    }));

  it("hgetex with a missing field", () =>
    t.targetVersion("8.0.0", async () => {
      await r().hset("foo", "f1", "s1");

      expect(await r().hgetex("foo", "f1", "f2")).toEqual(["s1", null]);
    }));

  it("hgetex on a missing key", () =>
    t.targetVersion("8.0.0", async () => {
      expect(await r().hgetex("foo", "f1", "f2")).toEqual([null, null]);
      expect(await r().isExists("foo")).toBe(false);
    }));

  it("hgetex with ex", () =>
    t.targetVersion("8.0.0", async () => {
      await r().hset("foo", "f1", "s1");

      expect(await r().hgetex("foo", "f1", { ex: 4 })).toEqual(["s1"]);
      t.assertInRange([1, 4], (await r().httl("foo", "f1"))[0]);
    }));

  it("hgetex with px", () =>
    t.targetVersion("8.0.0", async () => {
      await r().hset("foo", "f1", "s1");

      expect(await r().hgetex("foo", "f1", { px: 500 })).toEqual(["s1"]);
      t.assertInRange([1, 500], (await r().hpttl("foo", "f1"))[0]);
    }));

  it("hgetex with exat", () =>
    t.targetVersion("8.0.0", async () => {
      await r().hset("foo", "f1", "s1");

      expect(await r().hgetex("foo", "f1", { exat: Math.floor(Date.now() / 1000) + 400 })).toEqual([
        "s1",
      ]);
      t.assertInRange([1, 405], (await r().httl("foo", "f1"))[0]);
    }));

  it("hgetex with pxat", () =>
    t.targetVersion("8.0.0", async () => {
      await r().hset("foo", "f1", "s1");

      const nowMs = Math.trunc(Number(Date.now() / 1000) * 1000);
      expect(await r().hgetex("foo", "f1", { pxat: nowMs + 400_000 })).toEqual(["s1"]);
      t.assertInRange([1, 405_000], (await r().hpttl("foo", "f1"))[0]);
    }));

  it("hgetex with persist", () =>
    t.targetVersion("8.0.0", async () => {
      await r().hset("foo", "f1", "s1");
      await r().hexpire("foo", 100, "f1");

      expect(await r().hgetex("foo", "f1", { persist: true })).toEqual(["s1"]);
      expect(await r().httl("foo", "f1")).toEqual([-1]);
    }));

  it("hgetex on the wrong type", () =>
    t.targetVersion("8.0.0", async () => {
      await r().rpush("foo", "s1");

      await expect(async () => {
        await r().hgetex("foo", "f1");
      }).rejects.toThrow(CommandError);
    }));

  it("hgetex with incompatible expiration options", () =>
    t.targetVersion("8.0.0", async () => {
      await expect(async () => {
        await r().hgetex("foo", "f1", { ex: 60, px: 60_000 });
      }).rejects.toThrow(ArgumentError);
      await expect(async () => {
        await r().hgetex("foo", "f1", { ex: 60, persist: true });
      }).rejects.toThrow(ArgumentError);
    }));

  it("hsetex", () =>
    t.targetVersion("8.0.0", async () => {
      expect(await r().hsetex("foo", "f1", "v1", "f2", "v2")).toBe(1);

      expect(await r().hget("foo", "f1")).toBe("v1");
      expect(await r().hget("foo", "f2")).toBe("v2");
      expect(await r().httl("foo", "f1", "f2")).toEqual([-1, -1]);
    }));

  it("variadic hsetex", () =>
    t.targetVersion("8.0.0", async () => {
      expect(await r().hsetex("foo", ["f1", "v1", "f2", "v2"])).toBe(1);

      expect(await r().hget("foo", "f1")).toBe("v1");
      expect(await r().hget("foo", "f2")).toBe("v2");
    }));

  it("hsetex with a hash", () =>
    t.targetVersion("8.0.0", async () => {
      expect(await r().hsetex("foo", { f1: "v1", f2: "v2" })).toBe(1);

      expect(await r().hget("foo", "f1")).toBe("v1");
      expect(await r().hget("foo", "f2")).toBe("v2");
    }));

  it("hsetex with ex", () =>
    t.targetVersion("8.0.0", async () => {
      expect(await r().hsetex("foo", "f1", "v1", { ex: 4 })).toBe(1);

      expect(await r().hget("foo", "f1")).toBe("v1");
      t.assertInRange([1, 4], (await r().httl("foo", "f1"))[0]);
    }));

  it("hsetex with px", () =>
    t.targetVersion("8.0.0", async () => {
      expect(await r().hsetex("foo", "f1", "v1", { px: 500 })).toBe(1);

      t.assertInRange([1, 500], (await r().hpttl("foo", "f1"))[0]);
    }));

  it("hsetex with exat", () =>
    t.targetVersion("8.0.0", async () => {
      expect(
        await r().hsetex("foo", "f1", "v1", { exat: Math.floor(Date.now() / 1000) + 400 }),
      ).toBe(1);

      t.assertInRange([1, 405], (await r().httl("foo", "f1"))[0]);
    }));

  it("hsetex with pxat", () =>
    t.targetVersion("8.0.0", async () => {
      const nowMs = Math.trunc(Number(Date.now() / 1000) * 1000);
      expect(await r().hsetex("foo", "f1", "v1", { pxat: nowMs + 400_000 })).toBe(1);

      t.assertInRange([1, 405_000], (await r().hpttl("foo", "f1"))[0]);
    }));

  it("hsetex with keepttl", () =>
    t.targetVersion("8.0.0", async () => {
      await r().hsetex("foo", "f1", "v1", { ex: 100 });

      expect(await r().hsetex("foo", "f1", "v2", { keepttl: true })).toBe(1);

      expect(await r().hget("foo", "f1")).toBe("v2");
      t.assertInRange([1, 100], (await r().httl("foo", "f1"))[0]);
    }));

  it("hsetex with fnx", () =>
    t.targetVersion("8.0.0", async () => {
      expect(await r().hsetex("foo", "f1", "v1", { fnx: true })).toBe(1);
      expect(await r().hget("foo", "f1")).toBe("v1");

      expect(await r().hsetex("foo", "f1", "v2", "f2", "v2", { fnx: true })).toBe(0);
      expect(await r().hget("foo", "f1")).toBe("v1");
      expect(await r().hget("foo", "f2")).toBeNull();
    }));

  it("hsetex with fxx", () =>
    t.targetVersion("8.0.0", async () => {
      expect(await r().hsetex("foo", "f1", "v1", { fxx: true })).toBe(0);
      expect(await r().hget("foo", "f1")).toBeNull();

      await r().hset("foo", "f1", "v1");

      expect(await r().hsetex("foo", "f1", "v2", { fxx: true })).toBe(1);
      expect(await r().hget("foo", "f1")).toBe("v2");
    }));

  it("hsetex with incompatible options", () =>
    t.targetVersion("8.0.0", async () => {
      await expect(async () => {
        await r().hsetex("foo", "f1", "v1", { ex: 60, keepttl: true });
      }).rejects.toThrow(ArgumentError);
      await expect(async () => {
        await r().hsetex("foo", "f1", "v1", { ex: 60, px: 60_000 });
      }).rejects.toThrow(ArgumentError);
      await expect(async () => {
        await r().hsetex("foo", "f1", "v1", { fnx: true, fxx: true });
      }).rejects.toThrow(ArgumentError);
    }));

  it("hsetex on the wrong type", () =>
    t.targetVersion("8.0.0", async () => {
      await r().rpush("foo", "s1");

      await expect(async () => {
        await r().hsetex("foo", "f1", "v1");
      }).rejects.toThrow(CommandError);
    }));

  it("hexists", async () => {
    expect(await r().hexists("foo", "f1")).toBe(false);

    await r().hset("foo", "f1", "s1");

    expect(await r().hexists("foo", "f1")).toBeTruthy();
  });

  it("hlen", async () => {
    expect(await r().hlen("foo")).toBe(0);

    await r().hset("foo", "f1", "s1");

    expect(await r().hlen("foo")).toBe(1);

    await r().hset("foo", "f2", "s2");

    expect(await r().hlen("foo")).toBe(2);
  });

  it("hkeys", async () => {
    expect(await r().hkeys("foo")).toEqual([]);

    await r().hset("foo", "f1", "s1");
    await r().hset("foo", "f2", "s2");

    expect(await r().hkeys("foo")).toEqual(["f1", "f2"]);
  });

  it("hrandfield", () =>
    t.targetVersion("6.2", async () => {
      expect(await r().hrandfield("foo")).toBeNull();
      expect(await r().hrandfield("foo", 1)).toEqual([]);

      const error = await assertRaises(ArgumentError, async () => {
        await r().hrandfield("foo", undefined, { withValues: true });
      });
      expect(error.message).toBe("count argument must be specified");

      await r().hset("foo", "f1", "s1");
      await r().hset("foo", "f2", "s2");

      expect(["f1", "f2"].includes((await r().hrandfield("foo")) as string)).toBeTruthy();
      expect(((await r().hrandfield("foo", 2)) as string[]).sort()).toEqual(["f1", "f2"]);
      expect(((await r().hrandfield("foo", -4)) as string[]).length).toBe(4);

      for (const [field, value] of (await r().hrandfield("foo", 2, {
        withValues: true,
      })) as [string, string][]) {
        expect(["f1", "f2"].includes(field)).toBeTruthy();
        expect(["s1", "s2"].includes(value)).toBeTruthy();
      }
    }));

  it("hvals", async () => {
    expect(await r().hvals("foo")).toEqual([]);

    await r().hset("foo", "f1", "s1");
    await r().hset("foo", "f2", "s2");

    expect(await r().hvals("foo")).toEqual(["s1", "s2"]);
  });

  it("hgetall", async () => {
    expect(await r().hgetall("foo")).toEqual({});

    await r().hset("foo", "f1", "s1");
    await r().hset("foo", "f2", "s2");

    expect(await r().hgetall("foo")).toEqual({ f1: "s1", f2: "s2" });
  });

  it("hmset", async () => {
    await r().hmset("hash", "foo1", "bar1", "foo2", "bar2");

    expect(await r().hget("hash", "foo1")).toBe("bar1");
    expect(await r().hget("hash", "foo2")).toBe("bar2");
  });

  it("hmset with invalid arguments", async () => {
    await expect(async () => {
      await r().hmset("hash", "foo1", "bar1", "foo2", "bar2", "foo3");
    }).rejects.toThrow(CommandError);
  });

  it("mapped hmset", async () => {
    await r().mappedHmset("foo", { f1: "s1", f2: "s2" });

    expect(await r().hget("foo", "f1")).toBe("s1");
    expect(await r().hget("foo", "f2")).toBe("s2");
  });

  it("hmget", async () => {
    await r().hset("foo", "f1", "s1");
    await r().hset("foo", "f2", "s2");
    await r().hset("foo", "f3", "s3");

    expect(await r().hmget("foo", "f2", "f3")).toEqual(["s2", "s3"]);
  });

  it("hmget mapped", async () => {
    await r().hset("foo", "f1", "s1");
    await r().hset("foo", "f2", "s2");
    await r().hset("foo", "f3", "s3");

    expect(await r().mappedHmget("foo", "f1")).toEqual({ f1: "s1" });
    expect(await r().mappedHmget("foo", "f1", "f2")).toEqual({ f1: "s1", f2: "s2" });
  });

  if (!overriddenTests.includes("mapped hmget in a pipeline returns hash"))
    it("mapped hmget in a pipeline returns hash", async () => {
      await r().hset("foo", "f1", "s1");
      await r().hset("foo", "f2", "s2");

      const result = await r().pipelined((pipeline) => pipeline.mappedHmget("foo", "f1", "f2"));

      expect(result[0]).toEqual({ f1: "s1", f2: "s2" });
    });

  it("hincrby", async () => {
    await r().hincrby("foo", "f1", 1);

    expect(await r().hget("foo", "f1")).toBe("1");

    await r().hincrby("foo", "f1", 2);

    expect(await r().hget("foo", "f1")).toBe("3");

    await r().hincrby("foo", "f1", -1);

    expect(await r().hget("foo", "f1")).toBe("2");
  });

  it("hincrbyfloat", async () => {
    await r().hincrbyfloat("foo", "f1", 1.23);

    expect(Number(await r().hget("foo", "f1"))).toBe(1.23);

    await r().hincrbyfloat("foo", "f1", 0.77);

    expect(await r().hget("foo", "f1")).toBe("2");

    await r().hincrbyfloat("foo", "f1", -0.1);

    expect(Number(await r().hget("foo", "f1"))).toBe(1.9);
  });

  it("hstrlen", async () => {
    await r().hmset("foo", "f1", "HelloWorld", "f2", 99, "f3", -256);
    expect(
      await (r() as Redis & { hstrlen(key: string, field: string): Promise<number> }).hstrlen(
        "foo",
        "f1",
      ),
    ).toBe(10);
    expect(
      await (r() as Redis & { hstrlen(key: string, field: string): Promise<number> }).hstrlen(
        "foo",
        "f2",
      ),
    ).toBe(2);
    expect(
      await (r() as Redis & { hstrlen(key: string, field: string): Promise<number> }).hstrlen(
        "foo",
        "f3",
      ),
    ).toBe(4);
  });

  it("hscan", async () => {
    await r().hmset("foo", "f1", "Jack", "f2", 33);
    const expected = [
      "0",
      [
        ["f1", "Jack"],
        ["f2", "33"],
      ],
    ];
    expect(await r().hscan("foo", 0)).toEqual(expected);
  });

  it("hexpire", () =>
    t.targetVersion("7.4.0", async () => {
      await r().hset("foo", "f1", "v2");

      expect(await r().hexpire("foo", 4, "f1")).toEqual([1]);
      t.assertInRange([1, 4], (await r().httl("foo", "f1"))[0]);
    }));

  it("httl", () =>
    t.targetVersion("7.4.0", async () => {
      expect([-2], String(await r().httl("foo", "f1"))).toBeTruthy();

      await r().hset("foo", "f1", "v2");

      expect([-1], String(await r().httl("foo", "f1"))).toBeTruthy();

      await r().hexpire("foo", 4, "f1");

      t.assertInRange([1, 4], (await r().httl("foo", "f1"))[0]);
    }));

  it("hpexpire", () =>
    t.targetVersion("7.4.0", async () => {
      await r().hset("foo", "f1", "v2");

      expect(await r().hpexpire("foo", 500, "f1")).toEqual([1]);
      t.assertInRange([1, 500], (await r().hpttl("foo", "f1"))[0]);
    }));

  it("hpexpire options", () =>
    t.targetVersion("7.4.0", async () => {
      await r().hset("foo", "f1", "v2");
      expect(await r().hpexpire("foo", 500_000, "f1", { xx: true })).toEqual([0]);
      expect(await r().hpttl("foo", "f1")).toEqual([-1]);

      expect(await r().hpexpire("foo", 500_000, "f1", { nx: true })).toEqual([1]);
      t.assertInRange([1, 500_000], (await r().hpttl("foo", "f1"))[0]);
      expect(await r().hpexpire("foo", 500_000, "f1", { nx: true })).toEqual([0]);

      expect(await r().hpexpire("foo", 500_000, "f1", { xx: true })).toEqual([1]);

      expect(await r().hpexpire("foo", 5_000_000, "f1", { lt: true })).toEqual([0]);
      expect(await r().hpexpire("foo", 50_000, "f1", { lt: true })).toEqual([1]);

      t.assertInRange([1, 50_000], (await r().hpttl("foo", "f1"))[0]);
      expect(await r().hpexpire("foo", 5_000_000, "f1", { gt: true })).toEqual([1]);
      t.assertInRange([50_000, 5_000_000], (await r().hpttl("foo", "f1"))[0]);
    }));

  it("hpttl", () =>
    t.targetVersion("7.4.0", async () => {
      expect([-2], String(await r().hpttl("foo", "f1"))).toBeTruthy();

      await r().hset("foo", "f1", "v2");

      expect([-1], String(await r().hpttl("foo", "f1"))).toBeTruthy();

      await r().hpexpire("foo", 400, "f1");

      t.assertInRange([1, 400], (await r().hpttl("foo", "f1"))[0]);
    }));

  it("hexpireat", () =>
    t.targetVersion("7.4.0", async () => {
      await r().hset("foo", "f1", "v2");

      expect(await r().hexpireat("foo", Math.floor(Date.now() / 1000) + 400, "f1", "f2")).toEqual([
        1, -2,
      ]);
      t.assertInRange([1, 405], (await r().httl("foo", "f1"))[0]);
    }));

  it("hexpireat with past timestamp", () =>
    t.targetVersion("7.4.0", async () => {
      await r().hset("foo", "f1", "v2");

      expect(await r().hexpireat("foo", Math.floor(Date.now() / 1000) - 4, "f1")).toEqual([2]);
      expect(await r().httl("foo", "f1")).toEqual([-2]);
    }));

  it("hexpireat options", () =>
    t.targetVersion("7.4.0", async () => {
      const now = Math.floor(Date.now() / 1000);

      await r().hset("foo", "f1", "v2");
      expect(await r().hexpireat("foo", now + 5_000, "f1", { xx: true })).toEqual([0]);
      expect(await r().httl("foo", "f1")).toEqual([-1]);

      expect(await r().hexpireat("foo", now + 5_000, "f1", { nx: true })).toEqual([1]);
      t.assertInRange([1, 5_005], (await r().httl("foo", "f1"))[0]);
      expect(await r().hexpireat("foo", now + 5_000, "f1", { nx: true })).toEqual([0]);

      expect(await r().hexpireat("foo", now + 5_000, "f1", { xx: true })).toEqual([1]);

      expect(await r().hexpireat("foo", now + 50_000, "f1", { lt: true })).toEqual([0]);
      expect(await r().hexpireat("foo", now + 500, "f1", { lt: true })).toEqual([1]);

      t.assertInRange([1, 505], (await r().httl("foo", "f1"))[0]);
      expect(await r().hexpireat("foo", now + 50_000, "f1", { gt: true })).toEqual([1]);
      t.assertInRange([500, 50_005], (await r().httl("foo", "f1"))[0]);
    }));

  it("hpexpireat", () =>
    t.targetVersion("7.4.0", async () => {
      await r().hset("foo", "f1", "v2");

      const nowMs = Math.trunc(Number(Date.now() / 1000) * 1000);
      expect(await r().hpexpireat("foo", nowMs + 400_000, "f1", "f2")).toEqual([1, -2]);
      t.assertInRange([1, 405_000], (await r().hpttl("foo", "f1"))[0]);
    }));

  it("hpexpireat with past timestamp", () =>
    t.targetVersion("7.4.0", async () => {
      await r().hset("foo", "f1", "v2");

      expect(
        await r().hpexpireat("foo", Math.trunc(Number(Date.now() / 1000) * 1000) - 4_000, "f1"),
      ).toEqual([2]);
      expect(await r().hpttl("foo", "f1")).toEqual([-2]);
    }));

  it("hpexpireat options", () =>
    t.targetVersion("7.4.0", async () => {
      const nowMs = Math.trunc(Number(Date.now() / 1000) * 1000);

      await r().hset("foo", "f1", "v2");
      expect(await r().hpexpireat("foo", nowMs + 5_000_000, "f1", { xx: true })).toEqual([0]);
      expect(await r().hpttl("foo", "f1")).toEqual([-1]);

      expect(await r().hpexpireat("foo", nowMs + 5_000_000, "f1", { nx: true })).toEqual([1]);
      t.assertInRange([1, 5_005_000], (await r().hpttl("foo", "f1"))[0]);
      expect(await r().hpexpireat("foo", nowMs + 5_000_000, "f1", { nx: true })).toEqual([0]);

      expect(await r().hpexpireat("foo", nowMs + 5_000_000, "f1", { xx: true })).toEqual([1]);

      expect(await r().hpexpireat("foo", nowMs + 50_000_000, "f1", { lt: true })).toEqual([0]);
      expect(await r().hpexpireat("foo", nowMs + 500_000, "f1", { lt: true })).toEqual([1]);

      t.assertInRange([1, 505_000], (await r().hpttl("foo", "f1"))[0]);
      expect(await r().hpexpireat("foo", nowMs + 50_000_000, "f1", { gt: true })).toEqual([1]);
      t.assertInRange([500_000, 50_005_000], (await r().hpttl("foo", "f1"))[0]);
    }));

  it("hexpiretime", () =>
    t.targetVersion("7.4.0", async () => {
      expect(await r().hexpiretime("foo", "f1")).toEqual([-2]);

      await r().hset("foo", "f1", "v2");

      expect(await r().hexpiretime("foo", "f1")).toEqual([-1]);

      await r().hexpireat("foo", Math.floor(Date.now() / 1000) + 400, "f1");

      t.assertInRange(
        [Math.floor(Date.now() / 1000) + 370, Math.floor(Date.now() / 1000) + 400],
        (await r().hexpiretime("foo", "f1"))[0],
      );
    }));

  it("hpexpiretime", () =>
    t.targetVersion("7.4.0", async () => {
      expect(await r().hpexpiretime("foo", "f1")).toEqual([-2]);

      await r().hset("foo", "f1", "v2");

      expect(await r().hpexpiretime("foo", "f1")).toEqual([-1]);

      await r().hpexpireat("foo", Math.trunc(Number(Date.now() / 1000) * 1000) + 400_000, "f1");

      const nowMs = Math.trunc(Number(Date.now() / 1000) * 1000);
      t.assertInRange([nowMs + 370_000, nowMs + 400_000], (await r().hpexpiretime("foo", "f1"))[0]);
    }));

  it("hpersist", () =>
    t.targetVersion("7.4.0", async () => {
      expect(await r().hpersist("foo", "f1")).toEqual([-2]);

      await r().hset("foo", "f1", "v1", "f2", "v2");

      expect(await r().hpersist("foo", "f1")).toEqual([-1]);

      await r().hexpire("foo", 100, "f1");

      expect(await r().hpersist("foo", "f1", "f2", "f3")).toEqual([1, -1, -2]);
      expect(await r().httl("foo", "f1")).toEqual([-1]);
    }));

  it("hexpire options", () =>
    t.targetVersion("7.4.0", async () => {
      await r().hset("foo", "f1", "v1");

      expect(await r().hexpire("foo", 100, "f1", { xx: true })).toEqual([0]);
      expect(await r().hexpire("foo", 100, "f1", { nx: true })).toEqual([1]);
      expect(await r().hexpire("foo", 100, "f1", { nx: true })).toEqual([0]);
      expect(await r().hexpire("foo", 100, "f1", { xx: true })).toEqual([1]);

      expect(await r().hexpire("foo", 1_000, "f1", { lt: true })).toEqual([0]);
      expect(await r().hexpire("foo", 50, "f1", { lt: true })).toEqual([1]);
      expect(await r().hexpire("foo", 1_000, "f1", { gt: true })).toEqual([1]);
      t.assertInRange([50, 1_000], (await r().httl("foo", "f1"))[0]);
    }));

  it("hash field expiration condition is exclusive", async () => {
    for (const call of [
      async () => await r().hexpire("foo", 100, "f1", { nx: true, xx: true }),
      async () => await r().hpexpire("foo", 100_000, "f1", { gt: true, lt: true }),
      async () =>
        await r().hexpireat("foo", Math.floor(Date.now() / 1000) + 100, "f1", {
          nx: true,
          gt: true,
        }),
      async () =>
        await r().hpexpireat("foo", Math.trunc(Number(Date.now() / 1000) * 1000) + 100_000, "f1", {
          xx: true,
          lt: true,
        }),
    ]) {
      await expect(async () => {
        await call();
      }).rejects.toThrow(ArgumentError);
    }
  });

  it("hash field expiration accepts array form fields", () =>
    t.targetVersion("7.4.0", async () => {
      await r().hset("foo", "f1", "v1", "f2", "v2");

      expect(await r().hexpire("foo", 100, ["f1", "f2"])).toEqual([1, 1]);
      expect(await r().hpexpire("foo", 100_000, ["f1", "f2"])).toEqual([1, 1]);
      expect(await r().hexpireat("foo", Math.floor(Date.now() / 1000) + 100, ["f1", "f2"])).toEqual(
        [1, 1],
      );
      expect(
        await r().hpexpireat("foo", Math.trunc(Number(Date.now() / 1000) * 1000) + 100_000, [
          "f1",
          "f2",
        ]),
      ).toEqual([1, 1]);
      expect((await r().httl("foo", ["f1", "f2"])).length).toBe(2);
      expect((await r().hpttl("foo", ["f1", "f2"])).length).toBe(2);
      expect((await r().hexpiretime("foo", ["f1", "f2"])).length).toBe(2);
      expect((await r().hpexpiretime("foo", ["f1", "f2"])).length).toBe(2);
      expect(await r().hpersist("foo", ["f1", "f2"])).toEqual([1, 1]);
    }));

  it("hash field expiration coerces time values", () =>
    t.targetVersion("7.4.0", async () => {
      await r().hset("foo", "f1", "v1");

      expect(await r().hexpire("foo", "100", "f1")).toEqual([1]);
      expect(await r().hexpireat("foo", String(Math.floor(Date.now() / 1000) + 100), "f1")).toEqual(
        [1],
      );
      expect(await r().hexpireat("foo", Date.now() / 1000 + 100, "f1")).toEqual([1]);
      expect(
        await r().hpexpireat(
          "foo",
          String(Math.trunc(Number(Date.now() / 1000) * 1000) + 100_000),
          "f1",
        ),
      ).toEqual([1]);
      await expect(async () => {
        await r().hexpireat("foo", "tomorrow", "f1");
      }).rejects.toThrow(ArgumentError);
    }));
}
