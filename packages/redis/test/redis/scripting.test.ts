import { CommandError, NoScriptError } from "@blazetrails/redis";
import { sortBy } from "@blazetrails/ruby-compat/enumerable";
import { succ } from "@blazetrails/ruby-compat/string/succ";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";

const FUNCTIONS_LIB = `#!lua name=mylib
local function myfunc(keys, args)
  return { keys, args }
end
redis.register_function('myfunc', myfunc)
redis.register_function{function_name='myfunc_ro', callback=myfunc, flags={'no-writes'}}
`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Reply = Record<string, any>;

describe.runIf(process.env.REDIS_URL)("TestScripting", () => {
  const t = new Client();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  const toSha = async (script: string) => (await r().script("load", script)) as string;

  const loadFunctions = async () => {
    await r().function("flush");
    await r().function("load", FUNCTIONS_LIB);
  };

  it("script exists", async () => {
    const a = await toSha("return 1");
    const b = succ(a);

    expect(await r().script("exists", a)).toBe(true);
    expect(await r().script("exists", b)).toBe(false);
    expect(await r().script("exists", [a])).toEqual([true]);
    expect(await r().script("exists", [b])).toEqual([false]);
    expect(await r().script("exists", [a, b])).toEqual([true, false]);
  });

  it("script flush", async () => {
    const sha = await toSha("return 1");
    expect(await r().script("exists", sha)).toBeTruthy();
    expect(await r().script("flush")).toBe("OK");
    expect(!(await r().script("exists", sha))).toBeTruthy();
  });

  it("script kill", async () => {
    await t.redisMock({ script: (arg) => `+${arg.toUpperCase()}` }, async (redis) => {
      expect(await redis.script("kill")).toBe("KILL");
    });
  });

  it("eval", async () => {
    expect(await r().eval("return #KEYS")).toBe(0);
    expect(await r().eval("return #ARGV")).toBe(0);
    expect(await r().eval("return KEYS", ["k1", "k2"])).toEqual(["k1", "k2"]);
    expect(await r().eval("return ARGV", [], ["a1", "a2"])).toEqual(["a1", "a2"]);
  });

  it("eval with options hash", async () => {
    expect(await r().eval("return #KEYS", {})).toBe(0);
    expect(await r().eval("return #ARGV", {})).toBe(0);
    expect(await r().eval("return KEYS", { keys: ["k1", "k2"] })).toEqual(["k1", "k2"]);
    expect(await r().eval("return ARGV", { argv: ["a1", "a2"] })).toEqual(["a1", "a2"]);
  });

  it("evalsha", async () => {
    expect(await r().evalsha(await toSha("return #KEYS"))).toBe(0);
    expect(await r().evalsha(await toSha("return #ARGV"))).toBe(0);
    expect(await r().evalsha(await toSha("return KEYS"), ["k1", "k2"])).toEqual(["k1", "k2"]);
    expect(await r().evalsha(await toSha("return ARGV"), [], ["a1", "a2"])).toEqual(["a1", "a2"]);
  });

  it("evalsha no script", async () => {
    await expect(t.redis.evalsha("invalid")).rejects.toThrow(NoScriptError);
  });

  it("evalsha with options hash", async () => {
    expect(await r().evalsha(await toSha("return #KEYS"), {})).toBe(0);
    expect(await r().evalsha(await toSha("return #ARGV"), {})).toBe(0);
    expect(await r().evalsha(await toSha("return KEYS"), { keys: ["k1", "k2"] })).toEqual([
      "k1",
      "k2",
    ]);
    expect(await r().evalsha(await toSha("return ARGV"), { argv: ["a1", "a2"] })).toEqual([
      "a1",
      "a2",
    ]);
  });

  it("function load", () =>
    t.targetVersion("7.0.0", async () => {
      await r().function("flush");

      expect(await r().function("load", FUNCTIONS_LIB)).toBe("mylib");
      await expect(r().function("load", FUNCTIONS_LIB)).rejects.toThrow(CommandError);
      expect(await r().function("load", FUNCTIONS_LIB, { replace: true })).toBe("mylib");
    }));

  it("function list", () =>
    t.targetVersion("7.0.0", async () => {
      await loadFunctions();

      const reply = (await r().function("list")) as Reply[];
      expect(reply.length).toBe(1);

      const library = reply[0];
      expect(library["library_name"]).toBe("mylib");
      expect(library["engine"]).toBe("LUA");
      expect(library["library_code"] ?? null).toBeNull();

      const functions = sortBy(library.functions as Reply[], (fn) => fn["name"]);
      expect(functions.map((fn) => fn["name"])).toEqual(["myfunc", "myfunc_ro"]);
      expect(functions[0]["description"]).toBeNull();
      expect(functions[0]["flags"]).toEqual([]);
      expect(functions.at(-1)!["flags"]).toEqual(["no-writes"]);
    }));

  it("function list with options", () =>
    t.targetVersion("7.0.0", async () => {
      await loadFunctions();

      expect(await r().function("list", { libraryname: "nosuchlib" })).toEqual([]);

      const reply = (await r().function("list", {
        libraryname: "mylib",
        withcode: true,
      })) as Reply[];
      expect(reply.length).toBe(1);
      expect(reply[0]["library_code"]).toBe(FUNCTIONS_LIB);

      const positional = (await r().function(
        "list",
        "LIBRARYNAME",
        "mylib",
        "WITHCODE",
      )) as Reply[];
      expect(positional.length).toBe(1);
      expect(positional[0]["library_code"]).toBe(FUNCTIONS_LIB);
    }));

  it("function delete", () =>
    t.targetVersion("7.0.0", async () => {
      await loadFunctions();

      expect(await r().function("delete", "mylib")).toBe("OK");
      expect(await r().function("list")).toEqual([]);
      await expect(r().function("delete", "mylib")).rejects.toThrow(CommandError);
    }));

  it("function flush", () =>
    t.targetVersion("7.0.0", async () => {
      await loadFunctions();

      expect(((await r().function("list")) as Reply[]).length).toBe(1);
      expect(await r().function("flush")).toBe("OK");
      expect(await r().function("list")).toEqual([]);

      await r().function("load", FUNCTIONS_LIB);
      expect(await r().function("flush", "ASYNC")).toBe("OK");
      expect(await r().function("list")).toEqual([]);
    }));

  it("function dump and restore", () =>
    t.targetVersion("7.0.0", async () => {
      await loadFunctions();

      const payload = await r().function("dump");
      expect(payload).toBeTypeOf("string");

      await r().function("flush");
      expect(await r().function("restore", payload)).toBe("OK");
      expect(
        ((await r().function("list")) as Reply[]).map((library) => library["library_name"]),
      ).toEqual(["mylib"]);

      await expect(r().function("restore", payload)).rejects.toThrow(CommandError);
      expect(await r().function("restore", payload, { policy: "replace" })).toBe("OK");
      expect(await r().function("restore", payload, { policy: "flush" })).toBe("OK");
    }));

  it("function stats", () =>
    t.targetVersion("7.0.0", async () => {
      await loadFunctions();

      const stats = (await r().function("stats")) as Reply;
      expect(stats["running_script"]).toBeNull();
      expect("LUA" in stats.engines).toBeTruthy();
      expect(stats.engines["LUA"]["libraries_count"]).toBeTypeOf("number");
      expect(stats.engines["LUA"]["functions_count"]).toBeTypeOf("number");
    }));

  it("function kill", () =>
    t.targetVersion("7.0.0", async () => {
      const error = await r()
        .function("kill")
        .catch((e) => e);
      await expect(Promise.reject(error)).rejects.toThrow(CommandError);
      expect((error as Error).message).toMatch(/NOTBUSY/);
    }));

  it("fcall", () =>
    t.targetVersion("7.0.0", async () => {
      await loadFunctions();

      expect(await r().fcall("myfunc")).toEqual([[], []]);
      expect(await r().fcall("myfunc", ["k1", "k2"])).toEqual([["k1", "k2"], []]);
      expect(await r().fcall("myfunc", ["k1"], ["a1", "a2"])).toEqual([["k1"], ["a1", "a2"]]);
    }));

  it("fcall with options hash", () =>
    t.targetVersion("7.0.0", async () => {
      await loadFunctions();

      expect(await r().fcall("myfunc", {})).toEqual([[], []]);
      expect(await r().fcall("myfunc", { keys: ["k1"], argv: ["a1"] })).toEqual([["k1"], ["a1"]]);
    }));

  it("fcall unknown function", () =>
    t.targetVersion("7.0.0", async () => {
      await loadFunctions();

      await expect(r().fcall("nosuchfunc")).rejects.toThrow(CommandError);
    }));

  it("fcall ro", () =>
    t.targetVersion("7.0.0", async () => {
      await loadFunctions();

      expect(await r().fcallRo("myfunc_ro", ["k1"], ["a1"])).toEqual([["k1"], ["a1"]]);
      expect(await r().fcallRo("myfunc_ro", { keys: ["k1"], argv: ["a1"] })).toEqual([
        ["k1"],
        ["a1"],
      ]);

      await expect(r().fcallRo("myfunc")).rejects.toThrow(CommandError);
    }));

  it("fcall in pipeline", () =>
    t.targetVersion("7.0.0", async () => {
      await loadFunctions();

      const result: Reply = await r().pipelined((pipeline) => {
        pipeline.fcall("myfunc", ["k1"], ["a1"]);
        pipeline.function("list");
      });

      expect(result[0]).toEqual([["k1"], ["a1"]]);
      expect(result.at(-1).map((library: Reply) => library["library_name"])).toEqual(["mylib"]);
    }));
});
