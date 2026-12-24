import type { Redis } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { beforeEach, expect, it } from "vitest";
import { type Generic, LOW_TIMEOUT, TIMEOUT } from "../helper.js";
import type { Commands } from "../support/redis-mock.js";

export function BlockingCommands(t: Generic): {
  mock: (options: { delay?: number }, blk: (r: Redis) => unknown) => Promise<unknown>;
} {
  const r = () => t.r as Redis;

  beforeEach(async () => {
    await r().rpush("{zap}foo", "s1");
    await r().rpush("{zap}foo", "s2");
    await r().rpush("{zap}bar", "s1");
    await r().rpush("{zap}bar", "s2");
    await r().zadd("{szap}foo", [0, "a", 1, "b", 2, "c"]);
    await r().zadd("{szap}bar", [0, "c", 1, "d", 2, "e"]);
  });

  type Obj = string | Obj[];

  function toProtocol(obj: Obj): string {
    if (Array.isArray(obj)) return `*${obj.length}\r\n${obj.map((e) => toProtocol(e)).join("")}`;
    return `$${obj.length}\r\n${obj}\r\n`;
  }

  function mock(options: { delay?: number }, blk: (r: Redis) => unknown): Promise<unknown> {
    const commands = buildMockCommands(options);
    return t.redisMock(commands, { timeout: TIMEOUT }, (redis) => blk(redis as Redis));
  }

  function buildMockCommands(options: { delay?: number } = {}): Commands {
    return {
      blmove: async (...args) => {
        if (options.delay != null) await rbFSleep(options.delay);
        return toProtocol(args.at(-1)!);
      },
      blmovem: async (...args) => {
        if (options.delay != null) await rbFSleep(options.delay);
        return toProtocol([args[4]]);
      },
      blpop: async (...args) => {
        if (options.delay != null) await rbFSleep(options.delay);
        return toProtocol([args[0], args.at(-1)!]);
      },
      brpop: async (...args) => {
        if (options.delay != null) await rbFSleep(options.delay);
        return toProtocol([args[0], args.at(-1)!]);
      },
      brpoplpush: async (...args) => {
        if (options.delay != null) await rbFSleep(options.delay);
        return toProtocol(args.at(-1)!);
      },
      bzmove: async (...args) => {
        if (options.delay != null) await rbFSleep(options.delay);
        return toProtocol([[args[3], "0"]]);
      },
      bzpopmax: async (...args) => {
        if (options.delay != null) await rbFSleep(options.delay);
        return toProtocol([args[0], args.at(-1)!]);
      },
      bzpopmin: async (...args) => {
        if (options.delay != null) await rbFSleep(options.delay);
        return toProtocol([args[0], args.at(-1)!]);
      },
    };
  }

  it("blmovem", () =>
    t.targetVersion("8.9", async () => {
      expect(await r().blmovem("{zap}foo", "{zap}bar", "LEFT", "RIGHT")).toEqual(["s1"]);
      expect(await r().lrange("{zap}foo", 0, -1)).toEqual(["s2"]);
      expect(await r().lrange("{zap}bar", 0, -1)).toEqual(["s1", "s2", "s1"]);
      expect(
        await r().blmovem("{zap}foo", "{zap}bar", "LEFT", "LEFT", { count: 5, order: "BULK" }),
      ).toEqual(["s2"]);
      expect(await r().lrange("{zap}bar", 0, -1)).toEqual(["s2", "s1", "s2", "s1"]);
      expect(
        await r().blmovem("{zap}bar", "{zap}foo", "RIGHT", "LEFT", { exactly: 2, order: "OBO" }),
      ).toEqual(["s2", "s1"]);
      expect(await r().lrange("{zap}foo", 0, -1)).toEqual(["s2", "s1"]);
    }));

  it("blmovem timeout", () =>
    t.targetVersion("8.9", () =>
      mock({}, async (r) => {
        expect(await r.blmovem("{zap}foo", "{zap}bar", "LEFT", "RIGHT")).toEqual(["0"]);
        expect(
          await r.blmovem("{zap}foo", "{zap}bar", "LEFT", "RIGHT", { timeout: LOW_TIMEOUT }),
        ).toEqual([String(LOW_TIMEOUT)]);
      }),
    ));

  it("blmovem blocks until timeout", () =>
    t.targetVersion("8.9", async () => {
      const timeout = LOW_TIMEOUT;
      expect(await r().blmovem("{zap}empty", "{zap}bar", "LEFT", "LEFT", { timeout })).toBeNull();
      expect(
        await r().blmovem("{zap}foo", "{zap}bar", "LEFT", "LEFT", {
          timeout,
          exactly: 5,
          order: "BULK",
        }),
      ).toBeNull();
      expect(await r().lrange("{zap}foo", 0, -1)).toEqual(["s1", "s2"]);
      expect(await r().lrange("{zap}bar", 0, -1)).toEqual(["s1", "s2"]);
    }));

  it("blmovem argument errors", () =>
    t.targetVersion("8.9", async () => {
      await expect(async () =>
        r().blmovem("{zap}foo", "{zap}bar", "LEFT", "MIDDLE" as "LEFT"),
      ).rejects.toThrow(ArgumentError);
      await expect(async () =>
        r().blmovem("{zap}foo", "{zap}bar", "LEFT", "RIGHT", {
          count: 1,
          exactly: 1,
          order: "BULK",
        }),
      ).rejects.toThrow(ArgumentError);
      await expect(async () =>
        r().blmovem("{zap}foo", "{zap}bar", "LEFT", "RIGHT", { count: 1 }),
      ).rejects.toThrow(ArgumentError);
      await expect(async () =>
        r().blmovem("{zap}foo", "{zap}bar", "LEFT", "RIGHT", { order: "BULK" }),
      ).rejects.toThrow(ArgumentError);
    }));

  it("bzmove", () =>
    t.targetVersion("8.11.242", async () => {
      expect(await r().bzmove("{szap}foo", "{szap}bar")).toEqual([["a", 0.0]]);
      expect(await r().bzmove("{szap}foo", "{szap}bar", { modifier: "MAX", count: 5 })).toEqual([
        ["c", 2.0],
        ["b", 1.0],
      ]);
      expect(await r().exists("{szap}foo")).toBe(0);
      expect(await r().zrange("{szap}bar", 0, -1, { withScores: true })).toEqual(
        Object.entries({ a: 0.0, b: 1.0, d: 1.0, c: 2.0, e: 2.0 }),
      );
    }));

  it("bzmove timeout", () =>
    t.targetVersion("8.11.242", () =>
      mock({}, async (r) => {
        const timeout = LOW_TIMEOUT;
        expect(await r.bzmove("{szap}foo", "{szap}bar")).toEqual([["0", 0.0]]);
        expect(await r.bzmove("{szap}foo", "{szap}bar", { timeout })).toEqual([[`${timeout}`, 0]]);
      }),
    ));

  it("bzmove blocks until timeout", () =>
    t.targetVersion("8.11.242", async () => {
      const timeout = LOW_TIMEOUT;
      expect(await r().bzmove("{szap}empty", "{szap}bar", { timeout })).toBeNull();
      expect(await r().zrange("{szap}bar", 0, -1)).toEqual(["c", "d", "e"]);
      const modifier = "MID";
      await expect(async () => r().bzmove("{szap}foo", "{szap}bar", { modifier })).rejects.toThrow(
        ArgumentError,
      );
    }));

  return { mock };
}
