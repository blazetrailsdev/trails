import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { CommandError } from "@blazetrails/redis";
import { assertRaises, type Generic } from "../helper.js";
import { expect, it } from "vitest";

export function Lists(t: Generic, overriddenTests: string[] = []): void {
  const r = () => t.r;
  if (!overriddenTests.includes("lmove"))
    it("lmove", () =>
      t.targetVersion("6.2", async () => {
        await r().lpush("foo", "s1");
        await r().lpush("foo", "s2");
        await r().lpush("bar", "s3");
        await r().lpush("bar", "s4");

        expect(await r().lmove("nonexistent", "foo", "LEFT", "LEFT")).toBeNull();

        expect(await r().lmove("foo", "foo", "LEFT", "RIGHT")).toBe("s2");
        expect(await r().lmove("foo", "foo", "LEFT", "LEFT")).toBe("s1");

        expect(await r().lmove("foo", "bar", "LEFT", "RIGHT")).toBe("s1");
        expect(await r().lrange("foo", 0, -1)).toEqual(["s2"]);
        expect(await r().lrange("bar", 0, -1)).toEqual(["s4", "s3", "s1"]);

        expect(await r().lmove("foo", "bar", "LEFT", "LEFT")).toBe("s2");
        expect(await r().lmove("foo", "bar", "LEFT", "LEFT")).toBeNull();
        expect(await r().lrange("bar", 0, -1)).toEqual(["s2", "s4", "s3", "s1"]);

        const error = await assertRaises(ArgumentError, async () => {
          await r().lmove("foo", "bar", "LEFT", "MIDDLE" as "LEFT");
        });
        expect(error.message).toBe("where_destination must be 'LEFT' or 'RIGHT'");
      }));

  if (!overriddenTests.includes("lmovem"))
    it("lmovem", () =>
      t.targetVersion("8.9", async () => {
        await r().rpush("foo", ["s1", "s2", "s3"]);
        await r().rpush("bar", ["s4", "s5"]);

        expect(await r().lmovem("nonexistent", "foo", "LEFT", "LEFT")).toBeNull();

        expect(await r().lmovem("foo", "bar", "LEFT", "LEFT")).toEqual(["s1"]);
        expect(await r().lmovem("foo", "bar", "RIGHT", "RIGHT")).toEqual(["s3"]);
        expect(await r().lrange("foo", 0, -1)).toEqual(["s2"]);
        expect(await r().lrange("bar", 0, -1)).toEqual(["s1", "s4", "s5", "s3"]);
      }));

  if (!overriddenTests.includes("lmovem count obo"))
    it("lmovem count obo", () =>
      t.targetVersion("8.9", async () => {
        await r().rpush("foo", ["1", "2", "3", "4", "5"]);
        await r().rpush("bar", ["6", "7", "8", "9", "10"]);

        expect(await r().lmovem("foo", "bar", "LEFT", "LEFT", { count: 3, order: "OBO" })).toEqual([
          "3",
          "2",
          "1",
        ]);
        expect(await r().lrange("bar", 0, -1)).toEqual(["3", "2", "1", "6", "7", "8", "9", "10"]);
        expect(await r().lrange("foo", 0, -1)).toEqual(["4", "5"]);

        expect(
          await r().lmovem("foo", "bar", "LEFT", "RIGHT", { count: 10, order: "OBO" }),
        ).toEqual(["4", "5"]);
        expect(await r().lrange("bar", -2, -1)).toEqual(["4", "5"]);
        expect(
          await r().lmovem("foo", "bar", "LEFT", "LEFT", { count: 2, order: "OBO" }),
        ).toBeNull();
      }));

  if (!overriddenTests.includes("lmovem count bulk"))
    it("lmovem count bulk", () =>
      t.targetVersion("8.9", async () => {
        await r().rpush("foo", ["1", "2", "3", "4", "5"]);
        await r().rpush("bar", ["6", "7", "8", "9", "10"]);

        expect(await r().lmovem("foo", "bar", "LEFT", "LEFT", { count: 3, order: "BULK" })).toEqual(
          ["1", "2", "3"],
        );
        expect(await r().lrange("bar", 0, -1)).toEqual(["1", "2", "3", "6", "7", "8", "9", "10"]);
        expect(await r().lrange("foo", 0, -1)).toEqual(["4", "5"]);
      }));

  if (!overriddenTests.includes("lmovem exactly"))
    it("lmovem exactly", () =>
      t.targetVersion("8.9", async () => {
        await r().rpush("foo", ["1", "2", "3"]);

        expect(
          await r().lmovem("foo", "bar", "LEFT", "RIGHT", { exactly: 2, order: "BULK" }),
        ).toEqual(["1", "2"]);
        expect(await r().lrange("bar", 0, -1)).toEqual(["1", "2"]);

        expect(
          await r().lmovem("foo", "bar", "LEFT", "RIGHT", { exactly: 2, order: "BULK" }),
        ).toBeNull();
        expect(await r().lrange("foo", 0, -1)).toEqual(["3"]);
        expect(await r().lrange("bar", 0, -1)).toEqual(["1", "2"]);
      }));

  if (!overriddenTests.includes("lmovem argument errors"))
    it("lmovem argument errors", () =>
      t.targetVersion("8.9", async () => {
        const error = await assertRaises(ArgumentError, async () => {
          await r().lmovem("foo", "bar", "LEFT", "MIDDLE" as "LEFT");
        });
        expect(error.message).toBe("where_destination must be 'LEFT' or 'RIGHT'");

        await expect(async () => {
          await r().lmovem("foo", "bar", "LEFT", "RIGHT", { count: 1, exactly: 1, order: "BULK" });
        }).rejects.toThrow(ArgumentError);

        await expect(async () => {
          await r().lmovem("foo", "bar", "LEFT", "RIGHT", { count: 1 });
        }).rejects.toThrow(ArgumentError);
        await expect(async () => {
          await r().lmovem("foo", "bar", "LEFT", "RIGHT", { order: "BULK" });
        }).rejects.toThrow(ArgumentError);

        await r().rpush("foo", "s1");
        await expect(async () => {
          await r().lmovem("foo", "bar", "LEFT", "RIGHT", { count: 0, order: "BULK" });
        }).rejects.toThrow(CommandError);

        await r().set("string", "value");
        await expect(async () => {
          await r().lmovem("string", "bar", "LEFT", "RIGHT", { count: 1, order: "BULK" });
        }).rejects.toThrow(CommandError);
        expect(await r().lrange("foo", 0, -1)).toEqual(["s1"]);
      }));

  it("lpush", async () => {
    await r().lpush("foo", "s1");
    await r().lpush("foo", "s2");

    expect(await r().llen("foo")).toBe(2);
    expect(await r().lpop("foo")).toBe("s2");
  });

  it("variadic lpush", async () => {
    expect(await r().lpush("foo", ["s1", "s2", "s3"])).toBe(3);
    expect(await r().llen("foo")).toBe(3);
    expect(await r().lpop("foo")).toBe("s3");
  });

  it("lpushx", async () => {
    await r().lpushx("foo", "s1");
    await r().lpush("foo", "s2");
    await r().lpushx("foo", "s3");

    expect(await r().llen("foo")).toBe(2);
    expect(await r().lrange("foo", 0, -1)).toEqual(["s3", "s2"]);
  });

  it("rpush", async () => {
    await r().rpush("foo", "s1");
    await r().rpush("foo", "s2");

    expect(await r().llen("foo")).toBe(2);
    expect(await r().rpop("foo")).toBe("s2");
  });

  it("variadic rpush", async () => {
    expect(await r().rpush("foo", ["s1", "s2", "s3"])).toBe(3);
    expect(await r().llen("foo")).toBe(3);
    expect(await r().rpop("foo")).toBe("s3");
  });

  it("rpushx", async () => {
    await r().rpushx("foo", "s1");
    await r().rpush("foo", "s2");
    await r().rpushx("foo", "s3");

    expect(await r().llen("foo")).toBe(2);
    expect(await r().lrange("foo", 0, -1)).toEqual(["s2", "s3"]);
  });

  it("llen", async () => {
    await r().rpush("foo", "s1");
    await r().rpush("foo", "s2");

    expect(await r().llen("foo")).toBe(2);
  });

  it("lrange", async () => {
    await r().rpush("foo", "s1");
    await r().rpush("foo", "s2");
    await r().rpush("foo", "s3");

    expect(await r().lrange("foo", 1, -1)).toEqual(["s2", "s3"]);
    expect(await r().lrange("foo", 0, 1)).toEqual(["s1", "s2"]);

    expect(await r().lrange("bar", 0, -1)).toEqual([]);
  });

  it("ltrim", async () => {
    await r().rpush("foo", "s1");
    await r().rpush("foo", "s2");
    await r().rpush("foo", "s3");

    await r().ltrim("foo", 0, 1);

    expect(await r().llen("foo")).toBe(2);
    expect(await r().lrange("foo", 0, -1)).toEqual(["s1", "s2"]);
  });

  it("lindex", async () => {
    await r().rpush("foo", "s1");
    await r().rpush("foo", "s2");

    expect(await r().lindex("foo", 0)).toBe("s1");
    expect(await r().lindex("foo", 1)).toBe("s2");
  });

  it("lset", async () => {
    await r().rpush("foo", "s1");
    await r().rpush("foo", "s2");

    expect(await r().lindex("foo", 1)).toBe("s2");
    expect(await r().lset("foo", 1, "s3")).toBeTruthy();
    expect(await r().lindex("foo", 1)).toBe("s3");

    await expect(async () => {
      await r().lset("foo", 4, "s3");
    }).rejects.toThrow(CommandError);
  });

  it("lrem", async () => {
    await r().rpush("foo", "s1");
    await r().rpush("foo", "s2");

    expect(await r().lrem("foo", 1, "s1")).toBe(1);
    expect(await r().lrange("foo", 0, -1)).toEqual(["s2"]);
  });

  it("lpop", async () => {
    await r().rpush("foo", "s1");
    await r().rpush("foo", "s2");

    expect(await r().llen("foo")).toBe(2);
    expect(await r().lpop("foo")).toBe("s1");
    expect(await r().llen("foo")).toBe(1);
    expect(await r().lpop("nonexistent")).toBeNull();
  });

  it("lpop count", () =>
    t.targetVersion("6.2", async () => {
      await r().rpush("foo", "s1");
      await r().rpush("foo", "s2");

      expect(await r().llen("foo")).toBe(2);
      expect(await r().lpop("foo", 2)).toEqual(["s1", "s2"]);
      expect(await r().llen("foo")).toBe(0);
    }));

  it("rpop", async () => {
    await r().rpush("foo", "s1");
    await r().rpush("foo", "s2");

    expect(await r().llen("foo")).toBe(2);
    expect(await r().rpop("foo")).toBe("s2");
    expect(await r().llen("foo")).toBe(1);
    expect(await r().rpop("nonexistent")).toBeNull();
  });

  it("rpop count", () =>
    t.targetVersion("6.2", async () => {
      await r().rpush("foo", "s1");
      await r().rpush("foo", "s2");

      expect(await r().llen("foo")).toBe(2);
      expect(await r().rpop("foo", 2)).toEqual(["s2", "s1"]);
      expect(await r().llen("foo")).toBe(0);
    }));

  it("linsert", async () => {
    await r().rpush("foo", "s1");
    await r().rpush("foo", "s3");
    await r().linsert("foo", "before", "s3", "s2");

    expect(await r().lrange("foo", 0, -1)).toEqual(["s1", "s2", "s3"]);

    await expect(async () => {
      await r().linsert("foo", "anywhere", "s3", "s2");
    }).rejects.toThrow(CommandError);
  });

  if (!overriddenTests.includes("rpoplpush"))
    it("rpoplpush", async () => {
      await r().rpush("foo", "s1");
      await r().rpush("foo", "s2");

      expect(await r().rpoplpush("foo", "bar")).toBe("s2");
      expect(await r().lrange("bar", 0, -1)).toEqual(["s2"]);
      expect(await r().rpoplpush("foo", "bar")).toBe("s1");
      expect(await r().lrange("bar", 0, -1)).toEqual(["s1", "s2"]);
    });

  it("variadic rpoplpush expand", async () => {
    await r().rpush("{1}foo", ["a", "b", "c"]);
    await r().rpush("{1}bar", ["d", "e", "f"]);
    expect(await r().rpoplpush("{1}foo", "{1}bar")).toBe("c");
  });

  it("blmpop", () =>
    t.targetVersion("7.0", async () => {
      expect(await r().blmpop(0.1, "{1}foo")).toBeNull();

      await r().lpush("{1}foo", ["a", "b", "c", "d", "e", "f", "g"]);
      expect(await r().blmpop(0.1, "{1}foo")).toEqual(["{1}foo", ["g"]]);
      expect(await r().blmpop(0.1, "{1}foo", { count: 2 })).toEqual(["{1}foo", ["f", "e"]]);

      await r().lpush("{1}foo2", ["a", "b"]);
      expect(await r().blmpop(0.1, "{1}foo", "{1}foo2", { modifier: "RIGHT" })).toEqual([
        "{1}foo",
        ["a"],
      ]);
    }));

  it("lmpop", () =>
    t.targetVersion("7.0", async () => {
      expect(await r().lmpop("{1}foo")).toBeNull();

      await r().lpush("{1}foo", ["a", "b", "c", "d", "e", "f", "g"]);
      expect(await r().lmpop("{1}foo")).toEqual(["{1}foo", ["g"]]);
      expect(await r().lmpop("{1}foo", { count: 2 })).toEqual(["{1}foo", ["f", "e"]]);

      await r().lpush("{1}foo2", ["a", "b"]);
      expect(await r().lmpop("{1}foo", "{1}foo2", { modifier: "RIGHT" })).toEqual([
        "{1}foo",
        ["a"],
      ]);
    }));
}
