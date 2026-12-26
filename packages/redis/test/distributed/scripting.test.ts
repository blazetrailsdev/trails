import {
  CannotDistribute,
  CommandError,
  Distributed as RedisDistributed,
} from "@blazetrails/redis";
import { succ } from "@blazetrails/ruby-compat/string/succ";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed, PORT, PROTOCOL, TIMEOUT } from "../helper.js";
import { RedisMock } from "../support/redis-mock.js";

const FUNCTIONS_LIB = `#!lua name=mylib
local function myfunc(keys, args)
  return { keys, args }
end
redis.register_function('myfunc', myfunc)
`;

describe.runIf(process.env.REDIS_URL)("TestDistributedScripting", () => {
  const t = new Distributed();
  const r = () => t.r;
  const opened: RedisDistributed[] = [];

  beforeEach((context) => t.setup(context));
  afterEach(async () => {
    for (const redis of opened.splice(0)) await redis.close();
    await t.teardown();
  });

  const toSha = async (script: string) => ((await r().script("load", script)) as string[])[0];

  const loadFunctions = async () => {
    await r().function("flush");
    await r().function("load", FUNCTIONS_LIB);
  };

  const build = async (...args: Parameters<typeof RedisDistributed.new>) => {
    const redis = await RedisDistributed.new(...args);
    opened.push(redis);
    return redis;
  };

  it("script exists", async () => {
    const a = await toSha("return 1");
    const b = succ(a);

    expect(await r().script("exists", a)).toEqual([true]);
    expect(await r().script("exists", b)).toEqual([false]);
    expect(await r().script("exists", [a])).toEqual([[true]]);
    expect(await r().script("exists", [b])).toEqual([[false]]);
    expect(await r().script("exists", [a, b])).toEqual([[true, false]]);
  });

  it("script flush", async () => {
    const sha = await toSha("return 1");
    expect((await r().script("exists", sha))[0]).toBeTruthy();
    expect(await r().script("flush")).toEqual(["OK"]);
    expect(!(await r().script("exists", sha))[0]).toBeTruthy();
  });

  it("script kill", async () => {
    await t.redisMock({ script: (arg) => `+${arg.toUpperCase()}` }, async (redis) => {
      expect(await redis.script("kill")).toEqual(["KILL"]);
    });
  });

  it("eval", async () => {
    await expect(async () => await r().eval("return #KEYS")).rejects.toThrow(CannotDistribute);

    await expect(async () => await r().eval("return KEYS", ["k1", "k2"])).rejects.toThrow(
      CannotDistribute,
    );

    expect(await r().eval("return KEYS", ["k1"])).toEqual(["k1"]);
    expect(await r().eval("return ARGV", ["k1"], ["a1", "a2"])).toEqual(["a1", "a2"]);
  });

  it("eval with options hash", async () => {
    await expect(async () => await r().eval("return #KEYS", {})).rejects.toThrow(CannotDistribute);

    await expect(async () => await r().eval("return KEYS", { keys: ["k1", "k2"] })).rejects.toThrow(
      CannotDistribute,
    );

    expect(await r().eval("return KEYS", { keys: ["k1"] })).toEqual(["k1"]);
    expect(await r().eval("return ARGV", { keys: ["k1"], argv: ["a1", "a2"] })).toEqual([
      "a1",
      "a2",
    ]);
  });

  it("evalsha", async () => {
    await expect(async () => await r().evalsha(await toSha("return #KEYS"))).rejects.toThrow(
      CannotDistribute,
    );

    await expect(
      async () => await r().evalsha(await toSha("return KEYS"), ["k1", "k2"]),
    ).rejects.toThrow(CannotDistribute);

    expect(await r().evalsha(await toSha("return KEYS"), ["k1"])).toEqual(["k1"]);
    expect(await r().evalsha(await toSha("return ARGV"), ["k1"], ["a1", "a2"])).toEqual([
      "a1",
      "a2",
    ]);
  });

  it("evalsha with options hash", async () => {
    await expect(async () => await r().evalsha(await toSha("return #KEYS"), {})).rejects.toThrow(
      CannotDistribute,
    );

    await expect(
      async () => await r().evalsha(await toSha("return KEYS"), { keys: ["k1", "k2"] }),
    ).rejects.toThrow(CannotDistribute);

    expect(await r().evalsha(await toSha("return KEYS"), { keys: ["k1"] })).toEqual(["k1"]);
    expect(
      await r().evalsha(await toSha("return ARGV"), { keys: ["k1"], argv: ["a1", "a2"] }),
    ).toEqual(["a1", "a2"]);
  });

  it("function", async () => {
    await t.targetVersion("7.0.0", async () => {
      await r().function("flush");

      expect(await r().function("load", FUNCTIONS_LIB)).toEqual(["mylib"]);
      expect(await r().function("load", FUNCTIONS_LIB, { replace: true })).toEqual(["mylib"]);

      const libraries = ((await r().function("list")) as Record<string, unknown>[][])[0];
      expect(libraries.map((library) => library["library_name"])).toEqual(["mylib"]);

      expect(await r().function("delete", "mylib")).toEqual(["OK"]);
      expect(await r().function("list")).toEqual([[]]);
    });
  });

  it("function runs once per physical server", async () => {
    await t.targetVersion("7.0.0", async () => {
      const nodeUrls = [`redis://127.0.0.1:${PORT}/14`, `redis://127.0.0.1:${PORT}/15`];
      const redis = await build(nodeUrls, { timeout: TIMEOUT, protocol: PROTOCOL });

      await redis.function("flush");
      expect(await redis.function("load", FUNCTIONS_LIB)).toEqual(["mylib"]);
      expect(await redis.function("delete", "mylib")).toEqual(["OK"]);
    });
  });

  it("function dedups sentinel backed nodes", async () => {
    await t.targetVersion("7.0.0", async () => {
      const sentinel = (command: string) => {
        switch (command) {
          case "get-master-addr-by-name":
            return ["127.0.0.1", String(PORT)];
          case "sentinels":
            return [];
          default:
            throw new Error(`Unexpected sentinel command ${command}`);
        }
      };

      await RedisMock.start({ sentinel }, {}, async (sentinelA) => {
        await RedisMock.start({ sentinel }, {}, async (sentinelB) => {
          const nodes = [
            { name: "shard-a", sentinels: [{ host: "127.0.0.1", port: sentinelA }], db: 14 },
            { name: "shard-b", sentinels: [{ host: "127.0.0.1", port: sentinelB }], db: 15 },
          ];
          const redis = await build(nodes, { timeout: TIMEOUT, protocol: PROTOCOL });

          await redis.function("flush");
          expect(await redis.function("load", FUNCTIONS_LIB)).toEqual(["mylib"]);
          expect(await redis.function("delete", "mylib")).toEqual(["OK"]);
        });
      });
    });
  });

  it("function kill when idle", async () => {
    await t.targetVersion("7.0.0", async () => {
      const error = await r()
        .function("kill")
        .catch((e: unknown) => e);
      await expect(Promise.reject(error)).rejects.toThrow(CommandError);
      expect((error as Error).message).toMatch(/NOTBUSY/);
    });
  });

  it("function kill tolerates idle nodes", async () => {
    const idle = () => "-NOTBUSY No scripts in execution right now.";
    const busy = () => "+OK";

    await RedisMock.start({ function: idle }, {}, async (idlePort) => {
      await RedisMock.start({ function: busy }, {}, async (busyPort) => {
        const nodeUrls = [`redis://127.0.0.1:${idlePort}`, `redis://127.0.0.1:${busyPort}`];
        const redis = await build(nodeUrls, { timeout: TIMEOUT, protocol: PROTOCOL });

        expect(await redis.function("kill")).toBe("OK");
      });
    });
  });

  it("fcall", async () => {
    await t.targetVersion("7.0.0", async () => {
      await loadFunctions();

      await expect(async () => await r().fcall("myfunc")).rejects.toThrow(CannotDistribute);

      await expect(async () => await r().fcall("myfunc", ["k1", "k2"])).rejects.toThrow(
        CannotDistribute,
      );

      expect(await r().fcall("myfunc", ["k1"], ["a1"])).toEqual([["k1"], ["a1"]]);
      expect(await r().fcall("myfunc", { keys: ["k1"], argv: ["a1"] })).toEqual([["k1"], ["a1"]]);
    });
  });

  it("fcall ro", async () => {
    await t.targetVersion("7.0.0", async () => {
      await loadFunctions();

      await expect(async () => await r().fcallRo("myfunc")).rejects.toThrow(CannotDistribute);

      await expect(async () => await r().fcallRo("myfunc", ["k1"])).rejects.toThrow(CommandError);
    });
  });
});
