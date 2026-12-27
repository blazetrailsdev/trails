import type { Redis } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { WrongTypeError } from "@blazetrails/redis";
import { type Generic } from "../helper.js";
import { expect, it } from "vitest";

export function Sets(t: Generic, overriddenTests: string[] = []): void {
  const r = () => t.r as Redis;
  it("sadd", async () => {
    expect(await r().sadd("foo", "s1")).toBe(1);
    expect(await r().sadd("foo", "s2")).toBe(1);
    expect(await r().sadd("foo", "s1")).toBe(0);

    expect((await r().smembers("foo")).sort()).toEqual(["s1", "s2"]);
  });

  it("sadd?", async () => {
    expect(await r().isSadd("foo", "s1")).toBe(true);
    expect(await r().isSadd("foo", "s2")).toBe(true);
    expect(await r().isSadd("foo", "s1")).toBe(false);

    expect((await r().smembers("foo")).sort()).toEqual(["s1", "s2"]);
  });

  it("variadic sadd", async () => {
    expect(await r().sadd("foo", ["s1", "s2"])).toBe(2);
    expect(await r().sadd("foo", ["s1", "s2", "s3"])).toBe(1);

    expect((await r().smembers("foo")).sort()).toEqual(["s1", "s2", "s3"]);
  });

  it("variadic sadd?", async () => {
    expect(await r().isSadd("foo", ["s1", "s2"])).toBe(true);
    expect(await r().isSadd("foo", ["s1", "s2", "s3"])).toBe(true);
    expect(await r().isSadd("foo", ["s1", "s2"])).toBe(false);

    expect((await r().smembers("foo")).sort()).toEqual(["s1", "s2", "s3"]);
  });

  it("srem", async () => {
    await r().sadd("foo", "s1");
    await r().sadd("foo", "s2");

    expect(await r().srem("foo", "s1")).toBe(1);
    expect(await r().srem("foo", "s3")).toBe(0);

    expect(await r().smembers("foo")).toEqual(["s2"]);
  });

  it("srem?", async () => {
    await r().sadd("foo", "s1");
    await r().sadd("foo", "s2");

    expect(await r().isSrem("foo", "s1")).toBe(true);
    expect(await r().isSrem("foo", "s3")).toBe(false);

    expect(await r().smembers("foo")).toEqual(["s2"]);
  });

  it("variadic srem", async () => {
    await r().sadd("foo", "s1");
    await r().sadd("foo", "s2");
    await r().sadd("foo", "s3");

    expect(await r().srem("foo", ["s1", "aaa"])).toBe(1);
    expect(await r().srem("foo", ["bbb", "ccc", "ddd"])).toBe(0);
    expect(await r().srem("foo", ["eee", "s3"])).toBe(1);

    expect(await r().smembers("foo")).toEqual(["s2"]);
  });

  it("variadic srem?", async () => {
    await r().sadd("foo", "s1");
    await r().sadd("foo", "s2");
    await r().sadd("foo", "s3");

    expect(await r().isSrem("foo", ["s1", "aaa"])).toBe(true);
    expect(await r().isSrem("foo", ["bbb", "ccc", "ddd"])).toBe(false);
    expect(await r().isSrem("foo", "eee", "s3")).toBe(true);

    expect(await r().smembers("foo")).toEqual(["s2"]);
  });

  it("spop", async () => {
    await r().sadd("foo", "s1");
    await r().sadd("foo", "s2");

    expect(["s1", "s2"].includes((await r().spop("foo")) as string)).toBeTruthy();
    expect(["s1", "s2"].includes((await r().spop("foo")) as string)).toBeTruthy();
    expect(await r().spop("foo")).toBeNull();
  });

  it("spop with positive count", async () => {
    await r().sadd("foo", "s1");
    await r().sadd("foo", "s2");
    await r().sadd("foo", "s3");
    await r().sadd("foo", "s4");

    const pops = (await r().spop("foo", 3)) as string[];

    expect(["s1", "s2", "s3", "s4"].filter((s) => pops.includes(s)).length !== 0).toBeTruthy();
    expect(pops.length).toBe(3);
    expect(await r().scard("foo")).toBe(1);
  });

  it("scard", async () => {
    expect(await r().scard("foo")).toBe(0);

    await r().sadd("foo", "s1");

    expect(await r().scard("foo")).toBe(1);

    await r().sadd("foo", "s2");

    expect(await r().scard("foo")).toBe(2);
  });

  it("sismember", async () => {
    expect(await r().sismember("foo", "s1")).toBe(false);

    await r().sadd("foo", "s1");

    expect(await r().sismember("foo", "s1")).toBe(true);
    expect(await r().sismember("foo", "s2")).toBe(false);
  });

  it("smismember", () =>
    t.targetVersion("6.2", async () => {
      expect(await r().smismember("foo", "s1")).toEqual([false]);

      await r().sadd("foo", "s1");
      expect(await r().smismember("foo", "s1")).toEqual([true]);

      await r().sadd("foo", "s3");
      expect(await r().smismember("foo", "s1", "s2", "s3")).toEqual([true, false, true]);
    }));

  it("smembers", async () => {
    expect(await r().smembers("foo")).toEqual([]);

    await r().sadd("foo", "s1");
    await r().sadd("foo", "s2");

    expect((await r().smembers("foo")).sort()).toEqual(["s1", "s2"]);
  });

  it("srandmember", async () => {
    await r().sadd("foo", "s1");
    await r().sadd("foo", "s2");

    for (let i = 0; i < 4; i++) {
      expect(["s1", "s2"].includes((await r().srandmember("foo")) as string)).toBeTruthy();
    }

    expect(await r().scard("foo")).toBe(2);
  });

  it("srandmember with positive count", async () => {
    await r().sadd("foo", "s1");
    await r().sadd("foo", "s2");
    await r().sadd("foo", "s3");
    await r().sadd("foo", "s4");

    for (let i = 0; i < 4; i++) {
      const sample = (await r().srandmember("foo", 3)) as string[];
      expect(["s1", "s2", "s3", "s4"].filter((s) => sample.includes(s)).length !== 0).toBeTruthy();

      expect(((await r().srandmember("foo", 3)) as string[]).length).toBe(3);
    }

    expect(await r().scard("foo")).toBe(4);
  });

  it("srandmember with negative count", async () => {
    await r().sadd("foo", "s1");
    await r().sadd("foo", "s2");
    await r().sadd("foo", "s3");
    await r().sadd("foo", "s4");

    for (let i = 0; i < 4; i++) {
      const sample = (await r().srandmember("foo", -6)) as string[];
      expect(["s1", "s2", "s3", "s4"].filter((s) => sample.includes(s)).length !== 0).toBeTruthy();
      expect(((await r().srandmember("foo", -6)) as string[]).length).toBe(6);
    }

    expect(await r().scard("foo")).toBe(4);
  });

  if (!overriddenTests.includes("smove"))
    it("smove", async () => {
      await r().sadd("foo", "s1");
      await r().sadd("bar", "s2");

      expect(await r().smove("foo", "bar", "s1")).toBeTruthy();
      expect(await r().sismember("bar", "s1")).toBeTruthy();
    });

  if (!overriddenTests.includes("sinter"))
    it("sinter", async () => {
      await r().sadd("foo", "s1");
      await r().sadd("foo", "s2");
      await r().sadd("bar", "s2");

      expect(await r().sinter("foo", "bar")).toEqual(["s2"]);
    });

  it("variadic smove expand", async () => {
    await r().sadd("{1}foo", "s1");
    await r().sadd("{1}foo", "s2");
    await r().sadd("{1}foo", "s3");
    await r().sadd("{1}bar", "s3");
    await r().sadd("{1}bar", "s4");
    await r().sadd("{1}bar", "s5");
    expect(await r().smove("{1}foo", "{1}bar", "s2")).toBe(true);
  });

  it("variadic sinter expand", async () => {
    await r().sadd("{1}foo", "s1");
    await r().sadd("{1}foo", "s2");
    await r().sadd("{1}foo", "s3");
    await r().sadd("{1}bar", "s3");
    await r().sadd("{1}bar", "s4");
    await r().sadd("{1}bar", "s5");
    expect(await r().sinter("{1}foo", "{1}bar")).toEqual(["s3"]);
  });

  if (!overriddenTests.includes("sinterstore"))
    it("sinterstore", async () => {
      await r().sadd("foo", "s1");
      await r().sadd("foo", "s2");
      await r().sadd("bar", "s2");

      await r().sinterstore("baz", "foo", "bar");

      expect(await r().smembers("baz")).toEqual(["s2"]);
    });

  it("variadic sinterstore expand", async () => {
    await r().sadd("{1}foo", "s1");
    await r().sadd("{1}foo", "s2");
    await r().sadd("{1}foo", "s3");
    await r().sadd("{1}bar", "s3");
    await r().sadd("{1}bar", "s4");
    await r().sadd("{1}bar", "s5");
    expect(await r().sinterstore("{1}baz", "{1}foo", "{1}bar")).toBe(1);
  });

  if (!overriddenTests.includes("sunion"))
    it("sunion", async () => {
      await r().sadd("foo", "s1");
      await r().sadd("foo", "s2");
      await r().sadd("bar", "s2");
      await r().sadd("bar", "s3");

      expect((await r().sunion("foo", "bar")).sort()).toEqual(["s1", "s2", "s3"]);
    });

  it("variadic sunion expand", async () => {
    await r().sadd("{1}foo", "s1");
    await r().sadd("{1}foo", "s2");
    await r().sadd("{1}foo", "s3");
    await r().sadd("{1}bar", "s3");
    await r().sadd("{1}bar", "s4");
    await r().sadd("{1}bar", "s5");
    expect((await r().sunion("{1}foo", "{1}bar")).sort()).toEqual(["s1", "s2", "s3", "s4", "s5"]);
  });

  if (!overriddenTests.includes("sunionstore"))
    it("sunionstore", async () => {
      await r().sadd("foo", "s1");
      await r().sadd("foo", "s2");
      await r().sadd("bar", "s2");
      await r().sadd("bar", "s3");

      await r().sunionstore("baz", "foo", "bar");

      expect((await r().smembers("baz")).sort()).toEqual(["s1", "s2", "s3"]);
    });

  it("variadic sunionstore expand", async () => {
    await r().sadd("{1}foo", "s1");
    await r().sadd("{1}foo", "s2");
    await r().sadd("{1}foo", "s3");
    await r().sadd("{1}bar", "s3");
    await r().sadd("{1}bar", "s4");
    await r().sadd("{1}bar", "s5");
    expect(await r().sunionstore("{1}baz", "{1}foo", "{1}bar")).toBe(5);
  });

  if (!overriddenTests.includes("sdiff"))
    it("sdiff", async () => {
      await r().sadd("foo", "s1");
      await r().sadd("foo", "s2");
      await r().sadd("bar", "s2");
      await r().sadd("bar", "s3");

      expect(await r().sdiff("foo", "bar")).toEqual(["s1"]);
      expect(await r().sdiff("bar", "foo")).toEqual(["s3"]);
    });

  it("variadic sdiff expand", async () => {
    await r().sadd("{1}foo", "s1");
    await r().sadd("{1}foo", "s2");
    await r().sadd("{1}foo", "s3");
    await r().sadd("{1}bar", "s3");
    await r().sadd("{1}bar", "s4");
    await r().sadd("{1}bar", "s5");
    expect((await r().sdiff("{1}foo", "{1}bar")).sort()).toEqual(["s1", "s2"]);
  });

  if (!overriddenTests.includes("sdiffstore"))
    it("sdiffstore", async () => {
      await r().sadd("foo", "s1");
      await r().sadd("foo", "s2");
      await r().sadd("bar", "s2");
      await r().sadd("bar", "s3");

      await r().sdiffstore("baz", "foo", "bar");

      expect(await r().smembers("baz")).toEqual(["s1"]);
    });

  it("variadic sdiffstore expand", async () => {
    await r().sadd("{1}foo", "s1");
    await r().sadd("{1}foo", "s2");
    await r().sadd("{1}foo", "s3");
    await r().sadd("{1}bar", "s3");
    await r().sadd("{1}bar", "s4");
    await r().sadd("{1}bar", "s5");
    expect(await r().sdiffstore("{1}baz", "{1}foo", "{1}bar")).toBe(2);
  });

  it("sdiffcard", () =>
    t.targetVersion("8.10", async () => {
      await r().sadd("{1}foo", ["s1", "s2", "s3", "s4", "s5"]);
      await r().sadd("{1}bar", ["s3", "s4"]);
      await r().sadd("{1}baz", "s5");

      expect(await r().sdiffcard("{1}foo", "{1}bar", "{1}baz")).toBe(2);
      expect(await r().sdiffcard("{1}bar", "{1}foo")).toBe(0);
    }));

  it("sdiffcard with single key", () =>
    t.targetVersion("8.10", async () => {
      await r().sadd("{1}foo", ["s1", "s2", "s3"]);

      expect(await r().sdiffcard("{1}foo")).toBe(3);
      expect(await r().sdiffcard("{1}nonexistent")).toBe(0);
    }));

  it("variadic sdiffcard expand", () =>
    t.targetVersion("8.10", async () => {
      await r().sadd("{1}foo", ["s1", "s2", "s3"]);
      await r().sadd("{1}bar", "s3");

      expect(await r().sdiffcard(["{1}foo", "{1}bar"])).toBe(2);
    }));

  it("sdiffcard with limit", () =>
    t.targetVersion("8.10", async () => {
      await r().sadd("{1}foo", ["s1", "s2", "s3", "s4"]);
      await r().sadd("{1}bar", "s4");

      expect(await r().sdiffcard("{1}foo", "{1}bar", { limit: 2 })).toBe(2);
      expect(await r().sdiffcard("{1}foo", "{1}bar", { limit: 0 })).toBe(3);
    }));

  it("sunioncard", () =>
    t.targetVersion("8.10", async () => {
      await r().sadd("{1}foo", ["s1", "s2", "s3"]);
      await r().sadd("{1}bar", ["s3", "s4"]);

      expect(await r().sunioncard("{1}foo", "{1}bar")).toBe(4);
    }));

  it("sunioncard with single key", () =>
    t.targetVersion("8.10", async () => {
      await r().sadd("{1}foo", ["s1", "s2", "s3"]);

      expect(await r().sunioncard("{1}foo")).toBe(3);
      expect(await r().sunioncard("{1}nonexistent")).toBe(0);
    }));

  it("variadic sunioncard expand", () =>
    t.targetVersion("8.10", async () => {
      await r().sadd("{1}foo", ["s1", "s2"]);
      await r().sadd("{1}bar", ["s2", "s3"]);

      expect(await r().sunioncard(["{1}foo", "{1}bar"])).toBe(3);
    }));

  it("sunioncard with approx", () =>
    t.targetVersion("8.10", async () => {
      await r().sadd("{1}foo", ["s1", "s2", "s3"]);
      await r().sadd("{1}bar", ["s3", "s4"]);

      expect(await r().sunioncard("{1}foo", "{1}bar", { approx: true })).toEqual(
        await r().sunioncard("{1}foo", "{1}bar"),
      );
    }));

  it("sunioncard with limit", () =>
    t.targetVersion("8.10", async () => {
      await r().sadd("{1}foo", ["s1", "s2", "s3"]);
      await r().sadd("{1}bar", ["s3", "s4"]);

      expect(await r().sunioncard("{1}foo", "{1}bar", { limit: 2 })).toBe(2);
      expect(await r().sunioncard("{1}foo", "{1}bar", { limit: 0 })).toBe(4);
      expect(await r().sunioncard("{1}foo", "{1}bar", { approx: true, limit: 2 })).toBe(2);
    }));

  it("sintercard", () =>
    t.targetVersion("7.0.0", async () => {
      await r().sadd("{1}foo", ["s1", "s2", "s3", "s4"]);
      await r().sadd("{1}bar", ["s2", "s3", "s4", "s5"]);
      await r().sadd("{1}baz", ["s3", "s4", "s6"]);

      expect(await r().sintercard("{1}foo", "{1}bar")).toBe(3);
      expect(await r().sintercard("{1}foo", "{1}bar", "{1}baz")).toBe(2);
    }));

  it("sintercard with single key", () =>
    t.targetVersion("7.0.0", async () => {
      await r().sadd("{1}foo", ["s1", "s2", "s3"]);

      expect(await r().sintercard("{1}foo")).toBe(3);
      expect(await r().sintercard("{1}nonexistent")).toBe(0);
    }));

  it("sintercard with missing key", () =>
    t.targetVersion("7.0.0", async () => {
      await r().sadd("{1}foo", ["s1", "s2", "s3"]);

      expect(await r().sintercard("{1}foo", "{1}nonexistent")).toBe(0);
    }));

  it("variadic sintercard expand", () =>
    t.targetVersion("7.0.0", async () => {
      await r().sadd("{1}foo", ["s1", "s2", "s3"]);
      await r().sadd("{1}bar", ["s2", "s3"]);

      expect(await r().sintercard(["{1}foo", "{1}bar"])).toBe(2);
    }));

  it("sintercard with limit", () =>
    t.targetVersion("7.0.0", async () => {
      await r().sadd("{1}foo", ["s1", "s2", "s3", "s4"]);
      await r().sadd("{1}bar", ["s2", "s3", "s4"]);

      expect(await r().sintercard("{1}foo", "{1}bar", { limit: 1 })).toBe(1);
      expect(await r().sintercard("{1}foo", "{1}bar", { limit: 0 })).toBe(3);
      expect(await r().sintercard("{1}foo", "{1}bar", { limit: 10 })).toBe(3);
    }));

  if (!overriddenTests.includes("sscan"))
    it("sscan", async () => {
      await r().sadd("foo", ["1", "2", "3", "foo", "foobar", "feelsgood"]);
      expect((await r().sscan("foo", 0, { match: "f*" })).flat(Infinity).sort()).toEqual([
        "0",
        "feelsgood",
        "foo",
        "foobar",
      ]);
    });

  it("sexpire", () =>
    t.targetVersion("8.11", async () => {
      await r().sadd("foo", "m1");

      expect(await r().sexpire("foo", 4, "m1", "m2")).toEqual([1, -2]);
      t.assertInRange([1, 4], (await r().sttl("foo", "m1"))[0]);
      expect(await r().sexpire("nonexistent", 4, "m1")).toEqual([-2]);
    }));

  it("sexpire with zero ttl", () =>
    t.targetVersion("8.11", async () => {
      await r().sadd("foo", ["m1", "m2"]);

      expect(await r().sexpire("foo", 0, ["m1"])).toEqual([2]);
      expect(await r().smembers("foo")).toEqual(["m2"]);
    }));

  it("sexpire options", () =>
    t.targetVersion("8.11", async () => {
      await r().sadd("foo", "m1");
      expect(await r().sexpire("foo", 5_000, "m1", { xx: true })).toEqual([0]);

      expect(await r().sexpire("foo", 5_000, "m1", { nx: true })).toEqual([1]);
      expect(await r().sexpire("foo", 5_000, "m1", { nx: true })).toEqual([0]);

      expect(await r().sexpire("foo", 5_000, "m1", { xx: true })).toEqual([1]);

      expect(await r().sexpire("foo", 50_000, "m1", { lt: true })).toEqual([0]);
      expect(await r().sexpire("foo", 500, "m1", { lt: true })).toEqual([1]);

      expect(await r().sexpire("foo", 400, "m1", { gt: true })).toEqual([0]);
      expect(await r().sexpire("foo", 50_000, "m1", { gt: true })).toEqual([1]);
    }));

  it("sexpire with multiple conditions", async () => {
    await expect(async () => {
      await r().sexpire("foo", 10, "m1", { nx: true, xx: true });
    }).rejects.toThrow(ArgumentError);
  });

  it("sexpire with wrong type", () =>
    t.targetVersion("8.11", async () => {
      await r().set("foo", "bar");

      await expect(async () => {
        await r().sexpire("foo", 10, "m1");
      }).rejects.toThrow(WrongTypeError);
    }));

  it("spexpire", () =>
    t.targetVersion("8.11", async () => {
      await r().sadd("foo", "m1");

      expect(await r().spexpire("foo", 4_000, "m1", "m2")).toEqual([1, -2]);
      t.assertInRange([1, 4_000], (await r().spttl("foo", "m1"))[0]);
      expect(await r().spexpire("nonexistent", 4_000, "m1")).toEqual([-2]);
    }));

  it("spexpire with zero ttl", () =>
    t.targetVersion("8.11", async () => {
      await r().sadd("foo", ["m1", "m2"]);

      expect(await r().spexpire("foo", 0, ["m1"])).toEqual([2]);
      expect(await r().smembers("foo")).toEqual(["m2"]);
    }));

  it("spexpire options", () =>
    t.targetVersion("8.11", async () => {
      await r().sadd("foo", "m1");
      expect(await r().spexpire("foo", 5_000_000, "m1", { xx: true })).toEqual([0]);

      expect(await r().spexpire("foo", 5_000_000, "m1", { nx: true })).toEqual([1]);
      expect(await r().spexpire("foo", 5_000_000, "m1", { nx: true })).toEqual([0]);

      expect(await r().spexpire("foo", 5_000_000, "m1", { xx: true })).toEqual([1]);

      expect(await r().spexpire("foo", 50_000_000, "m1", { lt: true })).toEqual([0]);
      expect(await r().spexpire("foo", 500_000, "m1", { lt: true })).toEqual([1]);

      expect(await r().spexpire("foo", 400_000, "m1", { gt: true })).toEqual([0]);
      expect(await r().spexpire("foo", 50_000_000, "m1", { gt: true })).toEqual([1]);
    }));

  it("spexpire with multiple conditions", async () => {
    await expect(async () => {
      await r().spexpire("foo", 10, "m1", { gt: true, lt: true });
    }).rejects.toThrow(ArgumentError);
  });

  it("sexpireat", () =>
    t.targetVersion("8.11", async () => {
      await r().sadd("foo", "m1");

      expect(await r().sexpireat("foo", Math.floor(Date.now() / 1000) + 400, "m1", "m2")).toEqual([
        1, -2,
      ]);
      t.assertInRange([1, 405], (await r().sttl("foo", "m1"))[0]);
      expect(await r().sexpireat("nonexistent", Math.floor(Date.now() / 1000) + 400, "m1")).toEqual(
        [-2],
      );
    }));

  it("sexpireat with past timestamp", () =>
    t.targetVersion("8.11", async () => {
      await r().sadd("foo", ["m1", "m2"]);

      expect(await r().sexpireat("foo", Math.floor(Date.now() / 1000) - 4, ["m1"])).toEqual([2]);
      expect(await r().smembers("foo")).toEqual(["m2"]);
    }));

  it("sexpireat options", () =>
    t.targetVersion("8.11", async () => {
      const now = Math.floor(Date.now() / 1000);

      await r().sadd("foo", "m1");
      expect(await r().sexpireat("foo", now + 5_000, "m1", { xx: true })).toEqual([0]);

      expect(await r().sexpireat("foo", now + 5_000, "m1", { nx: true })).toEqual([1]);
      expect(await r().sexpireat("foo", now + 5_000, "m1", { nx: true })).toEqual([0]);

      expect(await r().sexpireat("foo", now + 5_000, "m1", { xx: true })).toEqual([1]);

      expect(await r().sexpireat("foo", now + 50_000, "m1", { lt: true })).toEqual([0]);
      expect(await r().sexpireat("foo", now + 500, "m1", { lt: true })).toEqual([1]);

      expect(await r().sexpireat("foo", now + 400, "m1", { gt: true })).toEqual([0]);
      expect(await r().sexpireat("foo", now + 50_000, "m1", { gt: true })).toEqual([1]);
    }));

  it("sexpireat with multiple conditions", async () => {
    await expect(async () => {
      await r().sexpireat("foo", Math.floor(Date.now() / 1000) + 10, "m1", { nx: true, gt: true });
    }).rejects.toThrow(ArgumentError);
  });

  it("spexpireat", () =>
    t.targetVersion("8.11", async () => {
      const nowMs = Math.trunc(Number(Date.now() / 1000) * 1000);
      await r().sadd("foo", "m1");

      expect(await r().spexpireat("foo", nowMs + 400_000, "m1", "m2")).toEqual([1, -2]);
      t.assertInRange([1, 400_500], (await r().spttl("foo", "m1"))[0]);
      expect(await r().spexpireat("nonexistent", nowMs + 400_000, "m1")).toEqual([-2]);
    }));

  it("spexpireat with past timestamp", () =>
    t.targetVersion("8.11", async () => {
      await r().sadd("foo", ["m1", "m2"]);

      expect(
        await r().spexpireat("foo", Math.trunc(Number(Date.now() / 1000) * 1000) - 4_000, ["m1"]),
      ).toEqual([2]);
      expect(await r().smembers("foo")).toEqual(["m2"]);
    }));

  it("spexpireat options", () =>
    t.targetVersion("8.11", async () => {
      const nowMs = Math.trunc(Number(Date.now() / 1000) * 1000);

      await r().sadd("foo", "m1");
      expect(await r().spexpireat("foo", nowMs + 5_000_000, "m1", { xx: true })).toEqual([0]);

      expect(await r().spexpireat("foo", nowMs + 5_000_000, "m1", { nx: true })).toEqual([1]);
      expect(await r().spexpireat("foo", nowMs + 5_000_000, "m1", { nx: true })).toEqual([0]);

      expect(await r().spexpireat("foo", nowMs + 5_000_000, "m1", { xx: true })).toEqual([1]);

      expect(await r().spexpireat("foo", nowMs + 50_000_000, "m1", { lt: true })).toEqual([0]);
      expect(await r().spexpireat("foo", nowMs + 500_000, "m1", { lt: true })).toEqual([1]);

      expect(await r().spexpireat("foo", nowMs + 400_000, "m1", { gt: true })).toEqual([0]);
      expect(await r().spexpireat("foo", nowMs + 50_000_000, "m1", { gt: true })).toEqual([1]);
    }));

  it("spexpireat with multiple conditions", async () => {
    await expect(async () => {
      await r().spexpireat("foo", 10, "m1", { xx: true, lt: true });
    }).rejects.toThrow(ArgumentError);
  });

  it("sttl", () =>
    t.targetVersion("8.11", async () => {
      expect(await r().sttl("foo", "m1")).toEqual([-2]);

      await r().sadd("foo", ["m1", "m2"]);
      expect(await r().sttl("foo", ["m1", "m2"])).toEqual([-1, -1]);

      await r().sexpire("foo", 4, "m1");
      const [ttl, noExpiry, missing] = await r().sttl("foo", "m1", "m2", "m3");
      t.assertInRange([1, 4], ttl);
      expect(noExpiry).toBe(-1);
      expect(missing).toBe(-2);
    }));

  it("spttl", () =>
    t.targetVersion("8.11", async () => {
      expect(await r().spttl("foo", "m1")).toEqual([-2]);

      await r().sadd("foo", ["m1", "m2"]);
      expect(await r().spttl("foo", ["m1", "m2"])).toEqual([-1, -1]);

      await r().spexpire("foo", 4_000, "m1");
      const [ttl, noExpiry, missing] = await r().spttl("foo", "m1", "m2", "m3");
      t.assertInRange([1, 4_000], ttl);
      expect(noExpiry).toBe(-1);
      expect(missing).toBe(-2);
    }));

  it("sexpiretime", () =>
    t.targetVersion("8.11", async () => {
      expect(await r().sexpiretime("foo", "m1")).toEqual([-2]);

      await r().sadd("foo", ["m1", "m2"]);
      expect(await r().sexpiretime("foo", "m1")).toEqual([-1]);

      const expireAt = Math.floor(Date.now() / 1000) + 400;
      await r().sexpireat("foo", expireAt, "m1");
      expect(await r().sexpiretime("foo", "m1", ["m2", "m3"])).toEqual([expireAt, -1, -2]);
    }));

  it("spexpiretime", () =>
    t.targetVersion("8.11", async () => {
      expect(await r().spexpiretime("foo", "m1")).toEqual([-2]);

      await r().sadd("foo", ["m1", "m2"]);
      expect(await r().spexpiretime("foo", "m1")).toEqual([-1]);

      const expireAtMs = Math.trunc(Number(Date.now() / 1000) * 1000) + 400_000;
      await r().spexpireat("foo", expireAtMs, "m1");
      expect(await r().spexpiretime("foo", "m1", ["m2", "m3"])).toEqual([expireAtMs, -1, -2]);
    }));

  it("spersist", () =>
    t.targetVersion("8.11", async () => {
      expect(await r().spersist("foo", "m1")).toEqual([-2]);

      await r().sadd("foo", ["m1", "m2"]);
      await r().sexpire("foo", 400, "m1");

      expect(await r().spersist("foo", "m1", ["m2", "m3"])).toEqual([1, -1, -2]);
      expect(await r().sttl("foo", "m1")).toEqual([-1]);
    }));

  it("saddex", () =>
    t.targetVersion("8.11", async () => {
      expect(await r().saddex("foo", "m1", "m2")).toBe(1);
      expect((await r().smembers("foo")).sort()).toEqual(["m1", "m2"]);
      expect(await r().sttl("foo", "m1", "m2")).toEqual([-1, -1]);

      expect(await r().saddex("foo", ["m1", "m3"], { ex: 100 })).toBe(1);
      const [ttlM1, ttlM2, ttlM3] = await r().sttl("foo", "m1", "m2", "m3");
      t.assertInRange([1, 100], ttlM1);
      expect(ttlM2).toBe(-1);
      t.assertInRange([1, 100], ttlM3);

      expect(await r().saddex("foo", "m3")).toBe(1);
      expect(await r().sttl("foo", "m3")).toEqual([-1]);
    }));

  it("saddex expiration options", () =>
    t.targetVersion("8.11", async () => {
      expect(await r().saddex("foo", "m1", { px: 5_000 })).toBe(1);
      t.assertInRange([1, 5_000], (await r().spttl("foo", "m1"))[0]);

      const expireAt = Math.floor(Date.now() / 1000) + 400;
      expect(await r().saddex("foo", "m2", { exat: expireAt })).toBe(1);
      expect(await r().sexpiretime("foo", "m2")).toEqual([expireAt]);

      const expireAtMs = Math.trunc(Number(Date.now() / 1000) * 1000) + 400_000;
      expect(await r().saddex("foo", "m3", { pxat: expireAtMs })).toBe(1);
      expect(await r().spexpiretime("foo", "m3")).toEqual([expireAtMs]);

      await r().saddex("foo", "m2", { keepttl: true });
      expect(await r().sexpiretime("foo", "m2")).toEqual([expireAt]);
    }));

  it("saddex conditions", () =>
    t.targetVersion("8.11", async () => {
      await r().sadd("foo", "m1");

      expect(await r().saddex("foo", "m1", "m2", { mnx: true, ex: 100 })).toBe(0);
      expect(await r().smembers("foo")).toEqual(["m1"]);
      expect(await r().sttl("foo", "m1")).toEqual([-1]);
      expect(await r().saddex("foo", "m2", { mnx: true, ex: 100 })).toBe(1);
      t.assertInRange([1, 100], (await r().sttl("foo", "m2"))[0]);

      expect(await r().saddex("foo", "m1", "m3", { mxx: true, ex: 100 })).toBe(0);
      expect(await r().sttl("foo", "m1")).toEqual([-1]);
      expect(await r().saddex("foo", "m1", { mxx: true, ex: 100 })).toBe(1);
      t.assertInRange([1, 100], (await r().sttl("foo", "m1"))[0]);
    }));

  it("saddex with conflicting options", async () => {
    await expect(async () => {
      await r().saddex("foo", "m1", { mnx: true, mxx: true });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().saddex("foo", "m1", { ex: 60, px: 60_000 });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().saddex("foo", "m1", { ex: 60, keepttl: true });
    }).rejects.toThrow(ArgumentError);
  });
}
