import { CommandError, Distributed } from "@blazetrails/redis";
import { describe, expect, it } from "vitest";
import { Client } from "../helper.js";
import { RedisMock } from "../support/redis-mock.js";

describe("himport fieldset registry", () => {
  const t = new Client();

  function himport() {
    const prepared = new Set<string>();
    const calls: string[][] = [];
    const handler = (...args: string[]) => {
      calls.push(args);
      if (args[0] === "PREPARE") prepared.add(args[1]);
      return args[0] === "SET" && !prepared.has(args[2]) ? "-ERR no such fieldset" : "+OK";
    };
    return { calls, handler, prepared };
  }

  it("does not find a schema for an unprepared Object.prototype name", async () => {
    const { calls, handler } = himport();
    await t.redisMock({ himport: handler }, async (redis) => {
      for (const name of ["never", "constructor", "__proto__"]) {
        await expect(redis.himportSet("k", name, "v")).rejects.toThrow(CommandError);
      }
    });
    expect(calls.map(([subcommand]) => subcommand)).toEqual(["SET", "SET", "SET"]);
  });

  it("recovers a prepared __proto__ until every fieldset is discarded", async () => {
    const { calls, handler, prepared } = himport();
    await t.redisMock({ himport: handler }, async (redis) => {
      const registry = redis._himportFieldsets;
      await redis.himportPrepare("__proto__", "f1");
      prepared.clear();
      expect(await redis.himportSet("k", "__proto__", "v")).toBe("OK");
      await redis.himportDiscardAll();
      expect(redis._himportFieldsets).toBe(registry);
      expect(registry.size).toBe(0);
    });
    expect(calls.slice(2, 4)).toEqual([
      ["PREPARE", "__proto__", "f1"],
      ["SET", "k", "__proto__", "v"],
    ]);
  });

  it("replays fieldsets to a new node in insertion order", async () => {
    const { calls, handler } = himport();
    await RedisMock.start({ himport: handler }, { concurrent: true }, async (port) => {
      const redis = new Distributed([`redis://127.0.0.1:${port}/0`]);
      for (const name of ["b", "1", "__proto__"]) await redis.himportPrepare(name, "f");
      calls.length = 0;
      await redis.addNode(`redis://127.0.0.1:${port}/1`);
      await redis.close();
    });
    expect(calls.map(([, name]) => name)).toEqual(["b", "1", "__proto__"]);
  });
});
