import { CommandError, type Redis } from "@blazetrails/redis";
import { expect, it } from "vitest";
import type { Generic } from "../helper.js";

export function ValueTypes(t: Generic, overriddenTests: string[] = []): void {
  const r = () => t.r as Redis;
  const now = () => Date.now() / 1000;

  it("exists", async () => {
    expect(await r().exists("foo")).toBe(0);

    await r().set("foo", "s1");

    expect(await r().exists("foo")).toBe(1);
    expect(await r().exists(["foo"])).toBe(1);
  });

  it("variadic exists", async () => {
    expect(await r().exists("{1}foo", "{1}bar")).toBe(0);

    await r().set("{1}foo", "s1");

    expect(await r().exists("{1}foo", "{1}bar")).toBe(1);

    await r().set("{1}bar", "s2");

    expect(await r().exists("{1}foo", "{1}bar")).toBe(2);
    expect(await r().exists(["{1}foo", "{1}bar"])).toBe(2);
  });

  it("exists?", async () => {
    expect(await r().isExists("{1}foo", "{1}bar")).toBe(false);

    await r().set("{1}foo", "s1");

    expect(await r().isExists("{1}foo")).toBe(true);
    expect(await r().isExists(["{1}foo"])).toBe(true);

    await r().set("{1}bar", "s1");

    expect(await r().isExists("{1}foo", "{1}bar")).toBe(true);
    expect(await r().isExists(["{1}foo", "{1}bar"])).toBe(true);
  });

  it("type", async () => {
    expect(await r().type("foo")).toBe("none");

    await r().set("foo", "s1");

    expect(await r().type("foo")).toBe("string");
  });

  it("keys", async () => {
    await r().set("f", "s1");
    await r().set("fo", "s2");
    await r().set("foo", "s3");

    expect((await r().keys("f*")).sort()).toEqual(["f", "fo", "foo"]);
  });

  it("expire", async () => {
    await r().set("foo", "s1");
    expect(await r().expire("foo", 2)).toBeTruthy();
    t.assertInRange([0, 2], await r().ttl("foo"));

    await t.targetVersion("7.0.0", async () => {
      await r().set("bar", "s2");
      expect(await r().expire("bar", 5, { xx: true })).toBeFalsy();
      expect(await r().expire("bar", 5, { nx: true })).toBeTruthy();
      expect(await r().expire("bar", 5, { nx: true })).toBeFalsy();
      expect(await r().expire("bar", 5, { xx: true })).toBeTruthy();

      await r().expire("bar", 10);
      expect(await r().expire("bar", 15, { lt: true })).toBeFalsy();
      expect(await r().expire("bar", 5, { gt: true })).toBeFalsy();
      expect(await r().expire("bar", 15, { gt: true })).toBeTruthy();
      expect(await r().expire("bar", 5, { lt: true })).toBeTruthy();
    });
  });

  it("pexpire", async () => {
    await r().set("foo", "s1");
    expect(await r().pexpire("foo", 2000)).toBeTruthy();
    t.assertInRange([0, 2], await r().ttl("foo"));
  });

  it("pexpire keywords", () =>
    t.targetVersion("7.0.0", async () => {
      await r().set("bar", "s2");
      expect(await r().pexpire("bar", 5_000, { xx: true })).toBeFalsy();
      expect(await r().pexpire("bar", 5_000, { nx: true })).toBeTruthy();
      expect(await r().pexpire("bar", 5_000, { nx: true })).toBeFalsy();
      expect(await r().pexpire("bar", 5_000, { xx: true })).toBeTruthy();

      await r().pexpire("bar", 10_000);
      expect(await r().pexpire("bar", 15_000, { lt: true })).toBeFalsy();
      expect(await r().pexpire("bar", 5_000, { gt: true })).toBeFalsy();
      expect(await r().pexpire("bar", 15_000, { gt: true })).toBeTruthy();
      expect(await r().pexpire("bar", 5_000, { lt: true })).toBeTruthy();
    }));

  it("expireat", async () => {
    await r().set("foo", "s1");
    expect(await r().expireat("foo", Math.trunc(now() + 2))).toBeTruthy();
    t.assertInRange([0, 2], await r().ttl("foo"));
  });

  it("expireat keywords", () =>
    t.targetVersion("7.0.0", async () => {
      await r().set("bar", "s2");
      expect(await r().expireat("bar", Math.trunc(now() + 5), { xx: true })).toBeFalsy();
      expect(await r().expireat("bar", Math.trunc(now() + 5), { nx: true })).toBeTruthy();
      expect(await r().expireat("bar", Math.trunc(now() + 5), { nx: true })).toBeFalsy();
      expect(await r().expireat("bar", Math.trunc(now() + 5), { xx: true })).toBeTruthy();

      await r().expireat("bar", Math.trunc(now() + 10));
      expect(await r().expireat("bar", Math.trunc(now() + 15), { lt: true })).toBeFalsy();
      expect(await r().expireat("bar", Math.trunc(now() + 5), { gt: true })).toBeFalsy();
      expect(await r().expireat("bar", Math.trunc(now() + 15), { gt: true })).toBeTruthy();
      expect(await r().expireat("bar", Math.trunc(now() + 5), { lt: true })).toBeTruthy();
    }));

  it("expiretime", () =>
    t.targetVersion("7.0.0", async () => {
      await r().set("foo", "blar");
      expect(await r().expiretime("foo")).toBe(-1);

      const expTime = Math.trunc(now() + 2);
      await r().expireat("foo", expTime);
      expect(await r().expiretime("foo")).toBe(expTime);

      expect(await r().expiretime("key-that-exists-not")).toBe(-2);
    }));

  it("pexpireat", async () => {
    await r().set("foo", "s1");
    expect(await r().pexpireat("foo", Math.trunc(now() + 2) * 1_000)).toBeTruthy();
    t.assertInRange([0, 2], await r().ttl("foo"));
  });

  it("pexpireat keywords", () =>
    t.targetVersion("7.0.0", async () => {
      await r().set("bar", "s2");
      expect(await r().pexpireat("bar", Math.trunc(now() + 5) * 1_000, { xx: true })).toBeFalsy();
      expect(await r().pexpireat("bar", Math.trunc(now() + 5) * 1_000, { nx: true })).toBeTruthy();
      expect(await r().pexpireat("bar", Math.trunc(now() + 5) * 1_000, { nx: true })).toBeFalsy();
      expect(await r().pexpireat("bar", Math.trunc(now() + 5) * 1_000, { xx: true })).toBeTruthy();

      await r().pexpireat("bar", Math.trunc(now() + 10) * 1_000);
      expect(await r().pexpireat("bar", Math.trunc(now() + 15) * 1_000, { lt: true })).toBeFalsy();
      expect(await r().pexpireat("bar", Math.trunc(now() + 5) * 1_000, { gt: true })).toBeFalsy();
      expect(await r().pexpireat("bar", Math.trunc(now() + 15) * 1_000, { gt: true })).toBeTruthy();
      expect(await r().pexpireat("bar", Math.trunc(now() + 5) * 1_000, { lt: true })).toBeTruthy();
    }));

  it("pexpiretime", () =>
    t.targetVersion("7.0.0", async () => {
      await r().set("foo", "blar");
      expect(await r().pexpiretime("foo")).toBe(-1);

      const expTime = Math.trunc(now() + 2) * 1_000;
      await r().pexpireat("foo", expTime);
      expect(await r().pexpiretime("foo")).toBe(expTime);

      expect(await r().pexpiretime("key-that-exists-not")).toBe(-2);
    }));

  it("persist", async () => {
    await r().set("foo", "s1");
    await r().expire("foo", 1);
    await r().persist("foo");

    expect((await r().ttl("foo")) === -1).toBeTruthy();
  });

  it("ttl", async () => {
    await r().set("foo", "s1");
    await r().expire("foo", 2);
    t.assertInRange([0, 2], await r().ttl("foo"));
  });

  it("pttl", async () => {
    await r().set("foo", "s1");
    await r().expire("foo", 2);
    t.assertInRange([1, 2000], await r().pttl("foo"));
  });

  it("dump and restore", async () => {
    await r().set("foo", "a");
    const v = await r().dump("foo");
    await r().del("foo");

    expect(await r().restore("foo", 1000, v)).toBeTruthy();
    expect(await r().get("foo")).toBe("a");
    expect([0, 1].includes(await r().ttl("foo"))).toBeTruthy();

    await r().rpush("bar", ["b", "c", "d"]);
    const w = await r().dump("bar");
    await r().del("bar");

    expect(await r().restore("bar", 1000, w)).toBeTruthy();
    expect(await r().lrange("bar", 0, -1)).toEqual(["b", "c", "d"]);
    expect([0, 1].includes(await r().ttl("bar"))).toBeTruthy();

    await r().set("bar", "somethingelse");
    await expect(r().restore("bar", 1000, w)).rejects.toThrow(CommandError);
    await expect(r().restore("bar", 1000, w, { replace: false })).rejects.toThrow(CommandError);
    expect(await r().get("bar")).toBe("somethingelse");
    expect(await r().restore("bar", 1000, w, { replace: true })).toBeTruthy();
    expect(await r().lrange("bar", 0, -1)).toEqual(["b", "c", "d"]);
    expect([0, 1].includes(await r().ttl("bar"))).toBeTruthy();
  });

  it("move", async () => {
    await r().select(14);
    await r().flushdb();

    await r().set("bar", "s3");

    await r().select(15);

    await r().set("foo", "s1");
    await r().set("bar", "s2");

    expect(await r().move("foo", 14)).toBeTruthy();
    expect(await r().get("foo")).toBeNull();

    expect(!(await r().move("bar", 14))).toBeTruthy();
    expect(await r().get("bar")).toBe("s2");

    await r().select(14);

    expect(await r().get("foo")).toBe("s1");
    expect(await r().get("bar")).toBe("s3");
  });

  const copy = () =>
    t.targetVersion("6.2", async () => {
      await t.withDb(14, async () => {
        await r().flushdb();

        await r().set("foo", "s1");
        await r().set("bar", "s2");

        expect(await r().copy("foo", "baz")).toBeTruthy();
        expect(await r().get("baz")).toBe("s1");

        expect(!(await r().copy("foo", "bar"))).toBeTruthy();
        expect(await r().copy("foo", "bar", { replace: true })).toBeTruthy();
        expect(await r().get("bar")).toBe("s1");
      });

      await t.withDb(15, async () => {
        await r().set("foo", "s3");
        await r().set("bar", "s4");
      });

      await t.withDb(14, async () => {
        expect(await r().copy("foo", "baz", { db: 15 })).toBeTruthy();
        expect(await r().get("foo")).toBe("s1");

        expect(!(await r().copy("foo", "bar", { db: 15 }))).toBeTruthy();
        expect(await r().copy("foo", "bar", { db: 15, replace: true })).toBeTruthy();
      });

      await t.withDb(15, async () => {
        expect(await r().get("baz")).toBe("s1");
        expect(await r().get("bar")).toBe("s1");
      });
    });

  if (!overriddenTests.includes("copy")) it("copy", copy);
}
