import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import type { Redis } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { WrongTypeError } from "@blazetrails/redis";
import type { Generic } from "../helper.js";
import type { Commands } from "../support/redis-mock.js";
import { expect, it } from "vitest";

export function Strings(t: Generic, overriddenTests: string[] = []): void {
  const r = () => t.r as Redis;
  const mock = (commands: Commands, block: (redis: Redis) => unknown) =>
    (t as Generic<Redis>).redisMock(commands, block);

  it("set and get", async () => {
    await r().set("foo", "s1");

    expect(await r().get("foo")).toBe("s1");
  });

  it("set and get with newline characters", async () => {
    await r().set("foo", "1\n");

    expect(await r().get("foo")).toBe("1\n");
  });

  it("set and get with non string value", async () => {
    const value = ["a", "b"];

    await r().set("foo", value);

    expect(await r().get("foo")).toEqual(rbObjAsString(value));
  });

  it("set and get with ascii characters", async () => {
    for (const i of Array.from({ length: 256 }, (_, i) => i)) {
      const str = `${String.fromCharCode(i)}---${String.fromCharCode(i)}`;
      await r().set("foo", str);

      expect(await r().get("foo")).toEqual(str);
    }
  });

  it("set with ex", async () => {
    await r().set("foo", "bar", { ex: 2 });
    t.assertInRange([0, 2], await r().ttl("foo"));
  });

  it("set with px", async () => {
    await r().set("foo", "bar", { px: 2000 });
    t.assertInRange([0, 2], await r().ttl("foo"));
  });

  it("set with exat", () =>
    t.targetVersion("6.2", async () => {
      await r().set("foo", "bar", { exat: Math.floor(Date.now() / 1000) + 2 });
      t.assertInRange([0, 2], await r().ttl("foo"));
    }));

  it("set with pxat", () =>
    t.targetVersion("6.2", async () => {
      await r().set("foo", "bar", { pxat: 1000 * Math.floor(Date.now() / 1000) + 2000 });
      t.assertInRange([0, 2], await r().ttl("foo"));
    }));

  it("set with nx", async () => {
    await r().set("foo", "qux", { nx: true });
    expect(!(await r().set("foo", "bar", { nx: true }))).toBeTruthy();
    expect(await r().get("foo")).toBe("qux");

    await r().del("foo");
    expect(await r().set("foo", "bar", { nx: true })).toBeTruthy();
    expect(await r().get("foo")).toBe("bar");
  });

  it("set with xx", async () => {
    await r().set("foo", "qux");
    expect(await r().set("foo", "bar", { xx: true })).toBeTruthy();
    expect(await r().get("foo")).toBe("bar");

    await r().del("foo");
    expect(!(await r().set("foo", "bar", { xx: true }))).toBeTruthy();
  });

  it("set with keepttl", () =>
    t.targetVersion("6.0.0", async () => {
      await r().set("foo", "qux", { ex: 2 });
      t.assertInRange([0, 2], await r().ttl("foo"));
      await r().set("foo", "bar", { keepttl: true });
      t.assertInRange([0, 2], await r().ttl("foo"));
    }));

  it("set with get", () =>
    t.targetVersion("6.2", async () => {
      await r().set("foo", "qux");

      expect(await r().set("foo", "bar", { get: true })).toBe("qux");
      expect(await r().get("foo")).toBe("bar");

      expect(await r().set("baz", "bar", { get: true })).toBeNull();
      expect(await r().get("baz")).toBe("bar");
    }));

  it("set with ifeq matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(await r().set("foo", "baz", { ifeq: "bar" })).toBeTruthy();
      expect(await r().get("foo")).toBe("baz");
    }));

  it("set with ifeq not matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(!(await r().set("foo", "baz", { ifeq: "nope" }))).toBeTruthy();
      expect(await r().get("foo")).toBe("bar");
    }));

  it("set with ifne matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(await r().set("foo", "baz", { ifne: "nope" })).toBeTruthy();
      expect(await r().get("foo")).toBe("baz");
    }));

  it("set with ifne not matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(!(await r().set("foo", "baz", { ifne: "bar" }))).toBeTruthy();
      expect(await r().get("foo")).toBe("bar");
    }));

  it("set with ifdeq matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");
      const digest = await r().digest("foo");

      expect(await r().set("foo", "baz", { ifdeq: digest })).toBeTruthy();
      expect(await r().get("foo")).toBe("baz");
    }));

  it("set with ifdeq not matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(!(await r().set("foo", "baz", { ifdeq: "0000000000000000" }))).toBeTruthy();
      expect(await r().get("foo")).toBe("bar");
    }));

  it("set with ifdne matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(await r().set("foo", "baz", { ifdne: "0000000000000000" })).toBeTruthy();
      expect(await r().get("foo")).toBe("baz");
    }));

  it("set with ifdne not matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");
      const digest = await r().digest("foo");

      expect(!(await r().set("foo", "baz", { ifdne: digest }))).toBeTruthy();
      expect(await r().get("foo")).toBe("bar");
    }));

  it("set with ifeq and get", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(await r().set("foo", "baz", { ifeq: "bar", get: true })).toBe("bar");
      expect(await r().get("foo")).toBe("baz");

      expect(await r().set("foo", "qux", { ifeq: "nope", get: true })).toBe("baz");
      expect(await r().get("foo")).toBe("baz");
    }));

  it("set with get preserves a previous value of ok", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "OK");

      expect(await r().set("foo", "baz", { ifeq: "OK", get: true })).toBe("OK");
      expect(await r().get("foo")).toBe("baz");
    }));

  it("set with get on a missing key returns nil not false", () =>
    t.targetVersion("8.4.0", async () => {
      await r().del("foo");

      expect(await r().set("foo", "bar", { nx: true, get: true })).toBeNull();
      expect(await r().get("foo")).toBe("bar");
    }));

  it("set with ifeq false is a comparison value not a missing condition", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "false");

      expect(await r().set("foo", "bar", { ifeq: false })).toBeTruthy();
      expect(await r().get("foo")).toBe("bar");
    }));

  it("set with ifeq false does not match a different value", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(!(await r().set("foo", "baz", { ifeq: false }))).toBeTruthy();
      expect(await r().get("foo")).toBe("bar");
    }));

  it("set with incompatible condition options", async () => {
    await expect(async () => {
      await r().set("foo", "bar", { nx: true, xx: true });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().set("foo", "bar", { ifeq: false, ifne: "y" });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().set("foo", "bar", { nx: true, ifeq: "x" });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().set("foo", "bar", { xx: true, ifne: "x" });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().set("foo", "bar", { ifeq: "x", ifne: "y" });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().set("foo", "bar", { ifeq: "x", ifdeq: "y" });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().set("foo", "bar", { ifne: "x", ifdne: "y" });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().set("foo", "bar", { ifdeq: "x", ifdne: "y" });
    }).rejects.toThrow(ArgumentError);
  });

  it("setex", async () => {
    expect(await r().setex("foo", 1, "bar")).toBeTruthy();
    expect(await r().get("foo")).toBe("bar");
    expect([0, 1].includes(await r().ttl("foo"))).toBeTruthy();
  });

  it("setex with non string value", async () => {
    const value = ["b", "a", "r"];

    expect(await r().setex("foo", 1, value)).toBeTruthy();
    expect(await r().get("foo")).toEqual(rbObjAsString(value));
    expect([0, 1].includes(await r().ttl("foo"))).toBeTruthy();
  });

  it("psetex", async () => {
    expect(await r().psetex("foo", 1000, "bar")).toBeTruthy();
    expect(await r().get("foo")).toBe("bar");
    expect([0, 1].includes(await r().ttl("foo"))).toBeTruthy();
  });

  it("psetex with non string value", async () => {
    const value = ["b", "a", "r"];

    expect(await r().psetex("foo", 1000, value)).toBeTruthy();
    expect(await r().get("foo")).toEqual(rbObjAsString(value));
    expect([0, 1].includes(await r().ttl("foo"))).toBeTruthy();
  });

  it("getex", () =>
    t.targetVersion("6.2", async () => {
      expect(await r().setex("foo", 1000, "bar")).toBeTruthy();
      expect(await r().getex("foo", { persist: true })).toBe("bar");
      expect(await r().ttl("foo")).toBe(-1);
    }));

  it("getdel", () =>
    t.targetVersion("6.2", async () => {
      expect(await r().set("foo", "bar")).toBeTruthy();
      expect(await r().getdel("foo")).toBe("bar");
      expect(await r().get("foo")).toBeNull();
    }));

  it("delex", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(await r().delex("foo")).toBe(1);
      expect(await r().get("foo")).toBeNull();
    }));

  it("delex on a missing key", () =>
    t.targetVersion("8.4.0", async () => {
      expect(await r().delex("foo")).toBe(0);
    }));

  it("delex with ifeq matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(await r().delex("foo", { ifeq: "bar" })).toBe(1);
      expect(await r().get("foo")).toBeNull();
    }));

  it("delex with ifeq not matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(await r().delex("foo", { ifeq: "nope" })).toBe(0);
      expect(await r().get("foo")).toBe("bar");
    }));

  it("delex with ifne matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(await r().delex("foo", { ifne: "nope" })).toBe(1);
      expect(await r().get("foo")).toBeNull();
    }));

  it("delex with ifne not matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(await r().delex("foo", { ifne: "bar" })).toBe(0);
      expect(await r().get("foo")).toBe("bar");
    }));

  it("delex with ifdeq matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");
      const digest = await r().digest("foo");

      expect(await r().delex("foo", { ifdeq: digest })).toBe(1);
      expect(await r().get("foo")).toBeNull();
    }));

  it("delex with ifdeq not matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(await r().delex("foo", { ifdeq: "0000000000000000" })).toBe(0);
      expect(await r().get("foo")).toBe("bar");
    }));

  it("delex with ifdne matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(await r().delex("foo", { ifdne: "0000000000000000" })).toBe(1);
      expect(await r().get("foo")).toBeNull();
    }));

  it("delex with ifdne not matching", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");
      const digest = await r().digest("foo");

      expect(await r().delex("foo", { ifdne: digest })).toBe(0);
      expect(await r().get("foo")).toBe("bar");
    }));

  it("delex with ifeq false is a comparison value not a missing condition", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "false");

      expect(await r().delex("foo", { ifeq: false })).toBe(1);
      expect(await r().get("foo")).toBeNull();
    }));

  it("delex with ifeq false does not match a different value", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      expect(await r().delex("foo", { ifeq: false })).toBe(0);
      expect(await r().get("foo")).toBe("bar");
    }));

  it("delex with incompatible condition options", async () => {
    await expect(async () => {
      await r().delex("foo", { ifeq: "x", ifne: "y" });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().delex("foo", { ifeq: "x", ifdeq: "y" });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().delex("foo", { ifne: "x", ifdne: "y" });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().delex("foo", { ifdeq: "x", ifdne: "y" });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().delex("foo", { ifeq: false, ifne: "y" });
    }).rejects.toThrow(ArgumentError);
  });

  it("getset", async () => {
    await r().set("foo", "bar");

    expect(await r().getset("foo", "baz")).toBe("bar");
    expect(await r().get("foo")).toBe("baz");
  });

  it("getset with non string value", async () => {
    await r().set("foo", "zap");

    const value = ["b", "a", "r"];

    expect(await r().getset("foo", value)).toBe("zap");
    expect(await r().get("foo")).toEqual(rbObjAsString(value));
  });

  it("setnx", async () => {
    await r().set("foo", "qux");
    expect(!(await r().setnx("foo", "bar"))).toBeTruthy();
    expect(await r().get("foo")).toBe("qux");

    await r().del("foo");
    expect(await r().setnx("foo", "bar")).toBeTruthy();
    expect(await r().get("foo")).toBe("bar");
  });

  it("setnx with non string value", async () => {
    const value = ["b", "a", "r"];

    await r().set("foo", "qux");
    expect(!(await r().setnx("foo", value))).toBeTruthy();
    expect(await r().get("foo")).toBe("qux");

    await r().del("foo");
    expect(await r().setnx("foo", value)).toBeTruthy();
    expect(await r().get("foo")).toEqual(rbObjAsString(value));
  });

  it("incr", async () => {
    expect(await r().incr("foo")).toBe(1);
    expect(await r().incr("foo")).toBe(2);
    expect(await r().incr("foo")).toBe(3);
  });

  it("incrby", async () => {
    expect(await r().incrby("foo", 1)).toBe(1);
    expect(await r().incrby("foo", 2)).toBe(3);
    expect(await r().incrby("foo", 3)).toBe(6);
  });

  it("incrbyfloat", async () => {
    expect(await r().incrbyfloat("foo", 1.23)).toBe(1.23);
    expect(await r().incrbyfloat("foo", 0.77)).toBe(2);
    expect(await r().incrbyfloat("foo", -0.1)).toBe(1.9);
  });

  it("increx", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().increx("foo")).toEqual([1, 1]);
      expect(await r().increx("foo")).toEqual([2, 1]);
    }));

  it("increx with integer selects byint", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().increx("foo", { by: 5 })).toEqual([5, 5]);
      expect(await r().increx("foo", { by: -10 })).toEqual([-5, -10]);
    }));

  it("increx with float selects byfloat", () =>
    t.targetVersion("8.8", async () => {
      await r().set("foo", "1.5");

      expect(await r().increx("foo", { by: 0.25 })).toEqual([1.75, 0.25]);
    }));

  it("increx mode follows the ruby type of by", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().increx("foo", { by: 5 })).toEqual([5, 5]);
      expect(await r().increx("foo", { by: 5.0 })).toEqual([10.0, 5.0]);
      await expect(async () => {
        await r().increx("foo", { by: "5" as unknown as number });
      }).rejects.toThrow(TypeError);
    }));

  it("increx with ubound skips out of bounds", () =>
    t.targetVersion("8.8", async () => {
      await r().set("foo", "99");

      expect(await r().increx("foo", { by: 5, ubound: 100 })).toEqual([99, 0]);
      expect(await r().get("foo")).toBe("99");
    }));

  it("increx with saturate caps at the bound", () =>
    t.targetVersion("8.8", async () => {
      await r().set("foo", "99");

      expect(await r().increx("foo", { by: 5, ubound: 100, saturate: true })).toEqual([100, 1]);
    }));

  it("increx with lbound", () =>
    t.targetVersion("8.8", async () => {
      await r().set("foo", "1");

      expect(await r().increx("foo", { by: -5, lbound: 0 })).toEqual([1, 0]);
      expect(await r().increx("foo", { by: -5, lbound: 0, saturate: true })).toEqual([0, -1]);
    }));

  it("increx bounds follow the mode", () =>
    t.targetVersion("8.8", async () => {
      await r().set("foo", "1.5");

      expect(await r().increx("foo", { by: 0.5, ubound: 2, saturate: true })).toEqual([2.0, 0.5]);

      await expect(async () => {
        await r().increx("foo", { by: 1, ubound: 2.9 });
      }).rejects.toThrow(TypeError);
      await expect(async () => {
        await r().increx("foo", { by: 1, lbound: -0.5 });
      }).rejects.toThrow(TypeError);
    }));

  it("increx with expiration", () =>
    t.targetVersion("8.8", async () => {
      await r().increx("foo", { by: 1, ex: 100 });

      t.assertInRange([0, 100], await r().ttl("foo"));
    }));

  it("increx with enx preserves existing ttl", () =>
    t.targetVersion("8.8", async () => {
      await r().set("foo", "10", { ex: 500 });

      expect(await r().increx("foo", { by: 1, ex: 10, enx: true })).toEqual([11, 1]);
      t.assertInRange([400, 500], await r().ttl("foo"));
    }));

  it("increx with persist", () =>
    t.targetVersion("8.8", async () => {
      await r().set("foo", "5", { ex: 1000 });
      await r().increx("foo", { by: 1, persist: true });

      expect(await r().ttl("foo")).toBe(-1);
    }));

  it("increx with invalid option combinations", () =>
    t.targetVersion("8.8", async () => {
      await expect(async () => {
        await r().increx("foo", { ex: 5, persist: true, enx: true });
      }).rejects.toThrow(ArgumentError);
      await expect(async () => {
        await r().increx("foo", { enx: true });
      }).rejects.toThrow(ArgumentError);

      await expect(async () => {
        await r().increx("foo", { ex: 5, px: 5_000 });
      }).rejects.toThrow(ArgumentError);
      await expect(async () => {
        await r().increx("foo", { exat: 1, persist: true });
      }).rejects.toThrow(ArgumentError);
    }));

  it("decr", async () => {
    await r().set("foo", 3);

    expect(await r().decr("foo")).toBe(2);
    expect(await r().decr("foo")).toBe(1);
    expect(await r().decr("foo")).toBe(0);
  });

  it("decrby", async () => {
    await r().set("foo", 6);

    expect(await r().decrby("foo", 3)).toBe(3);
    expect(await r().decrby("foo", 2)).toBe(1);
    expect(await r().decrby("foo", 1)).toBe(0);
  });

  it("append", async () => {
    await r().set("foo", "s");
    await r().append("foo", "1");

    expect(await r().get("foo")).toBe("s1");
  });

  it("getbit", async () => {
    await r().set("foo", "a");

    expect(await r().getbit("foo", 1)).toBe(1);
    expect(await r().getbit("foo", 2)).toBe(1);
    expect(await r().getbit("foo", 3)).toBe(0);
    expect(await r().getbit("foo", 4)).toBe(0);
    expect(await r().getbit("foo", 5)).toBe(0);
    expect(await r().getbit("foo", 6)).toBe(0);
    expect(await r().getbit("foo", 7)).toBe(1);
  });

  it("setbit", async () => {
    await r().set("foo", "a");

    await r().setbit("foo", 6, 1);

    expect(await r().get("foo")).toBe("c");
  });

  it("bitcount", async () => {
    await r().set("foo", "abcde");

    expect(await r().bitcount("foo", 1, 3)).toBe(10);
    expect(await r().bitcount("foo", 0, -1)).toBe(17);
  });

  it("bitcount bits range", () =>
    t.targetVersion("7.0", async () => {
      await r().set("foo", "abcde");

      expect(await r().bitcount("foo", 8, 31, { scale: "bit" })).toBe(10);
      expect(await r().bitcount("foo", 0, -1, { scale: "byte" })).toBe(17);
    }));

  it("bitrangeintarray", () =>
    t.targetVersion("8.11", async () => {
      for (const offset of [1, 7, 9, 30]) {
        await r().setbit("foo", offset, 1);
      }

      expect(await r().bitrangeintarray("foo", 0, -1)).toEqual([1, 7, 9, 30]);
      expect(await r().bitrangeintarray("foo", 1, -1)).toEqual([9, 30]);
      expect(await r().bitrangeintarray("foo", 10, 20)).toEqual([]);
      expect(await r().bitrangeintarray("nosuchkey", 0, -1)).toEqual([]);
    }));

  it("bitrangeintarray bit scale", () =>
    t.targetVersion("8.11", async () => {
      for (const offset of [1, 7, 9, 30]) {
        await r().setbit("foo", offset, 1);
      }

      expect(await r().bitrangeintarray("foo", 5, 10, { scale: "bit" })).toEqual([7, 9]);
    }));

  it("bitrangeintarray zeros", () =>
    t.targetVersion("8.11", async () => {
      for (const offset of [1, 7, 9, 30]) {
        await r().setbit("foo", offset, 1);
      }

      expect(await r().bitrangeintarray("foo", 24, 31, { scale: "bit", zeros: true })).toEqual([
        24, 25, 26, 27, 28, 29, 31,
      ]);
    }));

  it("bitrangeintarray limit", () =>
    t.targetVersion("8.11", async () => {
      for (const offset of [1, 7, 9, 30]) {
        await r().setbit("foo", offset, 1);
      }

      expect(await r().bitrangeintarray("foo", 2, -1, { scale: "bit", limit: 2 })).toEqual([7, 9]);

      expect(await r().bitrangeintarray("foo", 0, -1, { limit: 1 })).toEqual([1, 7]);
    }));

  it("bitrangeintarray wrong type", () =>
    t.targetVersion("8.11", async () => {
      await r().sadd("foo", "a");

      await expect(async () => {
        await r().bitrangeintarray("foo", 0, -1);
      }).rejects.toThrow(WrongTypeError);
    }));

  it("getrange", async () => {
    await r().set("foo", "abcde");

    expect(await r().getrange("foo", 1, 3)).toBe("bcd");
    expect(await r().getrange("foo", 0, -1)).toBe("abcde");
  });

  it("lcs", () =>
    t.targetVersion("7.0.0", async () => {
      await r().set("{1}foo", "ohmytext");
      await r().set("{1}bar", "mynewtext");

      expect(await r().lcs("{1}foo", "{1}bar")).toBe("mytext");
    }));

  it("lcs with len", () =>
    t.targetVersion("7.0.0", async () => {
      await r().set("{1}foo", "ohmytext");
      await r().set("{1}bar", "mynewtext");

      expect(await r().lcs("{1}foo", "{1}bar", { len: true })).toBe(6);
    }));

  it("lcs with idx", () =>
    t.targetVersion("7.0.0", async () => {
      await r().set("{1}foo", "ohmytext");
      await r().set("{1}bar", "mynewtext");

      const expected = {
        matches: [
          [
            [4, 7],
            [5, 8],
          ],
          [
            [2, 3],
            [0, 1],
          ],
        ],
        len: 6,
      };
      expect(await r().lcs("{1}foo", "{1}bar", { idx: true })).toEqual(expected);
    }));

  it("lcs with idx minmatchlen and withmatchlen", () =>
    t.targetVersion("7.0.0", async () => {
      await r().set("{1}foo", "ohmytext");
      await r().set("{1}bar", "mynewtext");

      expect(await r().lcs("{1}foo", "{1}bar", { idx: true, minmatchlen: 4 })).toEqual({
        matches: [
          [
            [4, 7],
            [5, 8],
          ],
        ],
        len: 6,
      });
      expect(
        await r().lcs("{1}foo", "{1}bar", { idx: true, minmatchlen: 4, withmatchlen: true }),
      ).toEqual({ matches: [[[4, 7], [5, 8], 4]], len: 6 });
    }));

  it("lcs with missing keys", () =>
    t.targetVersion("7.0.0", async () => {
      expect(await r().lcs("{1}missing1", "{1}missing2")).toBe("");
      expect(await r().lcs("{1}missing1", "{1}missing2", { len: true })).toBe(0);
      expect(await r().lcs("{1}missing1", "{1}missing2", { idx: true })).toEqual({
        matches: [],
        len: 0,
      });
    }));

  it("setrange", async () => {
    await r().set("foo", "abcde");

    await r().setrange("foo", 1, "bar");

    expect(await r().get("foo")).toBe("abare");
  });

  it("setrange with non string value", async () => {
    await r().set("foo", "abcde");

    const value = ["b", "a", "r"];

    await r().setrange("foo", 2, value);

    expect(await r().get("foo")).toBe(`ab${rbObjAsString(value)}`);
  });

  it("strlen", async () => {
    await r().set("foo", "lorem");

    expect(await r().strlen("foo")).toBe(5);
  });

  it("digest", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");

      const digest = await r().digest("foo");
      expect(digest).toBeTypeOf("string");
      expect(digest).toMatch(/^[0-9a-f]{16}$/);
    }));

  it("digest is stable for the same value", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");
      await r().set("baz", "bar");

      expect(await r().digest("baz")).toEqual(await r().digest("foo"));
    }));

  it("digest changes when value changes", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");
      const d1 = await r().digest("foo");

      await r().set("foo", "baz");
      const d2 = await r().digest("foo");

      expect(d2).not.toEqual(d1);
    }));

  it("digest on a missing key", () =>
    t.targetVersion("8.4.0", async () => {
      expect(await r().digest("foo")).toBeNull();
    }));

  if (!overriddenTests.includes("bitfield"))
    it("bitfield", async () => {
      await mock({ bitfield: () => "*2\r\n:1\r\n:0\r\n" }, async (redis) =>
        expect(
          await (redis as Redis & { bitfield(...args: unknown[]): Promise<number[]> }).bitfield(
            "foo",
            "INCRBY",
            "i5",
            100,
            1,
            "GET",
            "u4",
            0,
          ),
        ).toEqual([1, 0]),
      );
    });

  if (!overriddenTests.includes("mget"))
    it("mget", async () => {
      await r().set("{1}foo", "s1");
      await r().set("{1}bar", "s2");

      expect(await r().mget("{1}foo", "{1}bar")).toEqual(["s1", "s2"]);
      expect(await r().mget("{1}foo", "{1}bar", "{1}baz")).toEqual(["s1", "s2", null]);
      expect(await r().mget(["{1}foo", "{1}bar", "{1}baz"])).toEqual(["s1", "s2", null]);
    });

  if (!overriddenTests.includes("mget mapped"))
    it("mget mapped", async () => {
      await r().set("{1}foo", "s1");
      await r().set("{1}bar", "s2");

      let response = (await r().mappedMget("{1}foo", "{1}bar")) as Record<string, string | null>;

      expect(response["{1}foo"]).toBe("s1");
      expect(response["{1}bar"]).toBe("s2");

      response = (await r().mappedMget("{1}foo", "{1}bar", "{1}baz")) as Record<
        string,
        string | null
      >;

      expect(response["{1}foo"]).toBe("s1");
      expect(response["{1}bar"]).toBe("s2");
      expect(response["{1}baz"]).toBeNull();
    });

  if (!overriddenTests.includes("mapped mget in a pipeline returns hash"))
    it("mapped mget in a pipeline returns hash", async () => {
      await r().set("{1}foo", "s1");
      await r().set("{1}bar", "s2");

      const result = await r().pipelined((pipeline) => pipeline.mappedMget("{1}foo", "{1}bar"));

      expect(result[0]).toEqual({ "{1}foo": "s1", "{1}bar": "s2" });
    });

  if (!overriddenTests.includes("mset"))
    it("mset", async () => {
      await r().mset("{1}foo", "s1", "{1}bar", "s2");

      expect(await r().get("{1}foo")).toBe("s1");
      expect(await r().get("{1}bar")).toBe("s2");
    });

  if (!overriddenTests.includes("mset mapped"))
    it("mset mapped", async () => {
      await r().mappedMset({ "{1}foo": "s1", "{1}bar": "s2" });

      expect(await r().get("{1}foo")).toBe("s1");
      expect(await r().get("{1}bar")).toBe("s2");
    });

  if (!overriddenTests.includes("msetnx"))
    it("msetnx", async () => {
      await r().set("{1}foo", "s1");
      expect(await r().msetnx("{1}foo", "s2", "{1}bar", "s3")).toBe(false);
      expect(await r().get("{1}foo")).toBe("s1");
      expect(await r().get("{1}bar")).toBeNull();

      await r().del("{1}foo");
      expect(await r().msetnx("{1}foo", "s2", "{1}bar", "s3")).toBe(true);
      expect(await r().get("{1}foo")).toBe("s2");
      expect(await r().get("{1}bar")).toBe("s3");
    });

  if (!overriddenTests.includes("msetnx mapped"))
    it("msetnx mapped", async () => {
      await r().set("{1}foo", "s1");
      expect(await r().mappedMsetnx({ "{1}foo": "s2", "{1}bar": "s3" })).toBe(false);
      expect(await r().get("{1}foo")).toBe("s1");
      expect(await r().get("{1}bar")).toBeNull();

      await r().del("{1}foo");
      expect(await r().mappedMsetnx({ "{1}foo": "s2", "{1}bar": "s3" })).toBe(true);
      expect(await r().get("{1}foo")).toBe("s2");
      expect(await r().get("{1}bar")).toBe("s3");
    });

  if (!overriddenTests.includes("bitop"))
    it("bitop", async () => {
      await r().set("foo{1}", "a");
      await r().set("bar{1}", "b");

      await r().bitop("and", "foo&bar{1}", "foo{1}", "bar{1}");
      expect(await r().get("foo&bar{1}")).toBe("`");

      await r().bitop("and", "foo&bar{1}", ["foo{1}", "bar{1}"]);
      expect(await r().get("foo&bar{1}")).toBe("`");

      await r().bitop("or", "foo|bar{1}", "foo{1}", "bar{1}");
      expect(await r().get("foo|bar{1}")).toBe("c");
      await r().bitop("xor", "foo^bar{1}", "foo{1}", "bar{1}");
      expect(await r().get("foo^bar{1}")).toBe("\u0003");
      await r().bitop("not", "~foo{1}", "foo{1}");
      expect(await r().get("~foo{1}")).toEqual(strNew(Uint8Array.from([158])));
    });
}
