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

  return { mock };
}
