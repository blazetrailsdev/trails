import type { Redis } from "@blazetrails/redis";
import { RedisClient } from "@blazetrails/redis-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";
import { assertRaises, Himport } from "../lint/himport.js";

describe.runIf(process.env.REDIS_URL)("TestHimport", () => {
  const t = new Client();
  const r = () => t.r;
  const opened: Redis[] = [];
  const track = (redis: Redis) => {
    opened.push(redis);
    return redis;
  };

  beforeEach((context) => t.setup(context));
  afterEach(async () => {
    for (const redis of opened.splice(0)) await redis.close();
    await t.teardown();
  });

  const commandError = (error: unknown) =>
    error instanceof RedisClient.CommandError ? error : null;

  Himport(t);

  it("himport wire shape", async () => {
    const calls: string[][] = [];
    const handler = (...args: string[]) => {
      calls.push(args);
      return ["DISCARD", "DISCARDALL"].includes(args[0]) ? ":1" : "+OK";
    };

    await t.redisMock({ himport: handler }, async (redis) => {
      expect(await redis.himportPrepare("fs", "f1", "f2")).toBe("OK");
      expect(await redis.himportPrepare("fs2", ["f1", "f2"])).toBe("OK");
      expect(await redis.himportSet("k", "fs", "v1", "v2")).toBe("OK");
      expect(await redis.himportDiscard("fs")).toBe(1);
      expect(await redis.himportDiscardAll()).toBe(1);
    });

    expect(calls[0]).toEqual(["PREPARE", "fs", "f1", "f2"]);
    expect(calls[1]).toEqual(["PREPARE", "fs2", "f1", "f2"]);
    expect(calls[2]).toEqual(["SET", "k", "fs", "v1", "v2"]);
    expect(calls[3]).toEqual(["DISCARD", "fs"]);
    expect(calls[4]).toEqual(["DISCARDALL"]);
  });

  it("fieldsets are connection scoped", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("fs", ["f1"]);

      const other = track(t._newClient());
      const error = await assertRaises(() => other.himportSet("k1", "fs", ["v"]));
      expect(error.message).toMatch(/no such fieldset/);

      expect(await r().himportSet("k1", "fs", ["v"])).toBe("OK");
    }));

  it("himport set recovers after reconnect", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("fs", ["f1", "f2"]);
      await r().himportSet("k1", "fs", ["1", "2"]);

      await r().disconnectBang();

      expect(await r().himportSet("k2", "fs", ["3", "4"])).toBe("OK");
      expect(await r().hgetall("k2")).toEqual({ f1: "3", f2: "4" });
    }));

  it("himport set recovers after server side kill", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("fs", ["f1"]);
      await r().himportSet("k1", "fs", ["v"]);

      const admin = track(t._newClient());
      await admin.client("kill", "TYPE", "normal");

      expect(await r().himportSet("k2", "fs", ["v"])).toBe("OK");
    }));

  it("himport set does not recover when disabled", () =>
    t.targetVersion("8.9", async () => {
      const redis = track(t._newClient({ himportAutoPrepare: false }));
      await redis.himportPrepare("fs", ["f1"]);
      await redis.disconnectBang();

      const error = await assertRaises(() => redis.himportSet("k1", "fs", ["v"]));
      expect(error.message).toMatch(/no such fieldset/);
    }));

  it("himport set after discard does not auto prepare", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("fs", ["f1"]);
      await r().himportDiscard("fs");

      const error = await assertRaises(() => r().himportSet("k1", "fs", ["v"]));
      expect(error.message).toMatch(/no such fieldset/);
    }));

  it("recovery uses latest schema", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("fs", ["f1", "f2"]);
      await r().himportPrepare("fs", ["f1", "f2", "f3"]);

      await r().disconnectBang();

      expect(await r().himportSet("k1", "fs", ["1", "2", "3"])).toBe("OK");
      expect(await r().hgetall("k1")).toEqual({ f1: "1", f2: "2", f3: "3" });
    }));

  it("recovery retries exactly once", async () => {
    const calls: string[] = [];
    const handler = (...args: string[]) => {
      calls.push(args[0]);
      return args[0] === "PREPARE" ? "+OK" : "-ERR no such fieldset";
    };

    await t.redisMock({ himport: handler }, async (redis) => {
      await redis.himportPrepare("fs", ["f1"]);
      const error = await assertRaises(() => redis.himportSet("k", "fs", ["v"]));
      expect(error.message).toMatch(/no such fieldset/);
    });

    expect(calls).toEqual(["PREPARE", "SET", "PREPARE", "SET"]);
  });

  it("dup preserves himport auto prepare opt out", () =>
    t.targetVersion("8.9", async () => {
      const redis = track(t._newClient({ himportAutoPrepare: false }));
      const copy = track(redis.dup());

      await copy.himportPrepare("fs", ["f1"]);
      await copy.disconnectBang();

      const error = await assertRaises(() => copy.himportSet("k1", "fs", ["v"]));
      expect(error.message).toMatch(/no such fieldset/);
    }));

  it("himport set on dup client", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("fs", ["f1"]);

      const copy = track(r().dup());
      const error = await assertRaises(() => copy.himportSet("k1", "fs", ["v"]));
      expect(error.message).toMatch(/no such fieldset/);
    }));

  it("pipelined prepare and set single batch", () =>
    t.targetVersion("8.9", async () => {
      const results = await r().pipelined((pipeline) => {
        pipeline.himportPrepare("pipe", ["f1", "f2"]);
        pipeline.himportSet("pipe:1", "pipe", ["1", "2"]);
        pipeline.himportSet("pipe:2", "pipe", ["3", "4"]);
      });

      expect(results).toEqual(["OK", "OK", "OK"]);
      expect(await r().hgetall("pipe:1")).toEqual({ f1: "1", f2: "2" });
      expect(await r().hgetall("pipe:2")).toEqual({ f1: "3", f2: "4" });
    }));

  it("multi prepare and set", () =>
    t.targetVersion("8.9", async () => {
      const results = await r().multi((tx) => {
        tx.himportPrepare("txfs", ["f1"]);
        tx.himportSet("tx:1", "txfs", ["v"]);
      });

      expect(results).toEqual(["OK", "OK"]);
      expect(await r().hgetall("tx:1")).toEqual({ f1: "v" });
    }));

  it("pipelined failed prepare fails dependent sets", () =>
    t.targetVersion("8.9", async () => {
      const results = (await r().pipelined({ exception: false }, (pipeline) => {
        pipeline.himportPrepare("dupfs", ["f1", "f1"]);
        pipeline.himportSet("k1", "dupfs", ["v", "v"]);
      })) as Error[];

      expect(commandError(results[0])).toBeInstanceOf(RedisClient.CommandError);
      expect(results[0].message).toMatch(/duplicate field/);
      expect(commandError(results[1])).toBeInstanceOf(RedisClient.CommandError);
      expect(results[1].message).toMatch(/no such fieldset/);
    }));
});
