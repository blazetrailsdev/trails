import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";
import { Bless } from "../lint/bless.js";

describe.runIf(process.env.REDIS_URL)("TestCommandsOnBless", () => {
  const t = new Client();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Bless(t);

  it("bless wire shape", async () => {
    const calls: string[][] = [];
    const handler = (...args: string[]) => {
      calls.push(args);
      switch (args[0]) {
        case "GET":
          return ["NO-EVICT"];
        case "SCAN":
          return ["0", ["k1", "k2"]];
        default:
          return ":1";
      }
    };

    await t.redisMock({ bless: handler }, {}, async (redis) => {
      expect(await redis.blessGet("k")).toEqual(["NO-EVICT"]);
      expect(await redis.blessSet("k", "NO-EVICT")).toBe(true);
      expect(await redis.blessClear("k", "no-evict")).toBe(true);
      expect(await redis.blessScan(0, "NO-EVICT")).toEqual(["0", ["k1", "k2"]]);
      expect(await redis.blessScan("17", "NO-EVICT", { count: 10 })).toEqual(["0", ["k1", "k2"]]);
    });

    expect(calls[0]).toEqual(["GET", "k"]);
    expect(calls[1]).toEqual(["SET", "k", "NO-EVICT"]);
    expect(calls[2]).toEqual(["CLEAR", "k", "no-evict"]);
    expect(calls[3]).toEqual(["SCAN", "0", "NO-EVICT"]);
    expect(calls[4]).toEqual(["SCAN", "17", "NO-EVICT", "COUNT", "10"]);
  });

  it("bless set and clear boolify zero", async () => {
    const handler = () => ":0";

    await t.redisMock({ bless: handler }, {}, async (redis) => {
      expect(await redis.blessSet("k", "NO-EVICT")).toBe(false);
      expect(await redis.blessClear("k", "NO-EVICT")).toBe(false);
    });
  });

  it("bless scan rejects non integer count", () => {
    expect(() => r().blessScan(0, "NO-EVICT", { count: "ten" as never })).toThrow(ArgumentError);
  });

  it("bless scan each returns enumerator without block", () => {
    expect(r().blessScanEach("NO-EVICT")).toBeInstanceOf(Enumerator);
  });

  it("bless scan", () =>
    t.targetVersion("8.12", async () => {
      const blessed = ["b1", "b2", "b3"];
      for (const key of [...blessed, "plain1", "plain2"]) await r().set(key, "v");
      for (const key of blessed) await r().blessSet(key, "NO-EVICT");

      let cursor: unknown = 0;
      const found: string[] = [];
      for (;;) {
        let keys: string[];
        [cursor, keys] = await r().blessScan(cursor, "NO-EVICT");
        found.push(...keys);
        if (cursor === "0") break;
      }

      expect([...new Set(found)].sort()).toEqual(blessed);
    }));

  it("bless scan with count", () =>
    t.targetVersion("8.12", async () => {
      const blessed = Array.from({ length: 20 }, (_, i) => `b${String(i + 1).padStart(2, "0")}`);
      for (const key of blessed) {
        await r().set(key, "v");
        await r().blessSet(key, "NO-EVICT");
      }

      let cursor: unknown = 0;
      const found: string[] = [];
      for (;;) {
        let keys: string[];
        [cursor, keys] = await r().blessScan(cursor, "NO-EVICT", { count: 5 });
        found.push(...keys);
        if (cursor === "0") break;
      }

      expect([...new Set(found)].sort()).toEqual(blessed);
    }));

  it("bless scan each", () =>
    t.targetVersion("8.12", async () => {
      const blessed = ["b1", "b2", "b3"];
      for (const key of [...blessed, "plain1", "plain2"]) await r().set(key, "v");
      for (const key of blessed) await r().blessSet(key, "NO-EVICT");

      const all = (await (r().blessScanEach("NO-EVICT") as Enumerator).toA()) as string[];
      expect([...new Set(all)].sort()).toEqual(blessed);

      const yielded: string[] = [];
      await r().blessScanEach("NO-EVICT", { count: 2 }, (key) => yielded.push(key));
      expect([...new Set(yielded)].sort()).toEqual(blessed);
    }));

  it("bless scan each with no blessed keys", () =>
    t.targetVersion("8.12", async () => {
      await r().set("foo", "bar");

      expect(await (r().blessScanEach("NO-EVICT") as Enumerator).toA()).toEqual([]);
    }));

  it("bless in pipeline", () =>
    t.targetVersion("8.12", async () => {
      await r().set("foo", "bar");

      const [setFirst, setAgain, flags, cleared, scanned] = await r().pipelined((pipe) => {
        pipe.blessSet("foo", "NO-EVICT");
        pipe.blessSet("foo", "NO-EVICT");
        pipe.blessGet("foo");
        pipe.blessClear("foo", "NO-EVICT");
        pipe.blessScan(0, "NO-EVICT");
      });

      expect(setFirst).toBe(true);
      expect(setAgain).toBe(false);
      expect(flags).toEqual(["NO-EVICT"]);
      expect(cleared).toBe(true);
      expect(scanned).toEqual(["0", []]);
    }));

  it("bless in multi", () =>
    t.targetVersion("8.12", async () => {
      await r().set("foo", "bar");

      const result = await r().multi((tx) => {
        tx.blessSet("foo", "NO-EVICT");
        tx.blessGet("foo");
      });

      expect(result).toEqual([true, ["NO-EVICT"]]);
    }));
});
