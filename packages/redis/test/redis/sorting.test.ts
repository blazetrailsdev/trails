import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestSorting", () => {
  const t = new Client();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("sort", async () => {
    await r().set("foo:1", "s1");
    await r().set("foo:2", "s2");
    await r().rpush("bar", "1");
    await r().rpush("bar", "2");
    expect(await r().sort("bar", { get: "foo:*", limit: [0, 1] })).toEqual(["s1"]);
    expect(await r().sort("bar", { get: "foo:*", limit: [0, 1], order: "desc alpha" })).toEqual([
      "s2",
    ]);
  });

  it("sort with an array of gets", async () => {
    await r().set("foo:1:a", "s1a");
    await r().set("foo:1:b", "s1b");
    await r().set("foo:2:a", "s2a");
    await r().set("foo:2:b", "s2b");
    await r().rpush("bar", "1");
    await r().rpush("bar", "2");
    expect(await r().sort("bar", { get: ["foo:*:a", "foo:*:b"], limit: [0, 1] })).toEqual([
      ["s1a", "s1b"],
    ]);
    expect(
      await r().sort("bar", { get: ["foo:*:a", "foo:*:b"], limit: [0, 1], order: "desc alpha" }),
    ).toEqual([["s2a", "s2b"]]);
    expect(await r().sort("bar", { get: ["foo:*:a", "foo:*:b"] })).toEqual([
      ["s1a", "s1b"],
      ["s2a", "s2b"],
    ]);
  });

  it("sort with store", async () => {
    await r().set("foo:1", "s1");
    await r().set("foo:2", "s2");
    await r().rpush("bar", "1");
    await r().rpush("bar", "2");
    await r().sort("bar", { get: "foo:*", store: "baz" });
    expect(await r().lrange("baz", 0, -1)).toEqual(["s1", "s2"]);
  });

  it("sort with an array of gets and with store", async () => {
    await r().set("foo:1:a", "s1a");
    await r().set("foo:1:b", "s1b");
    await r().set("foo:2:a", "s2a");
    await r().set("foo:2:b", "s2b");
    await r().rpush("bar", "1");
    await r().rpush("bar", "2");
    await r().sort("bar", { get: ["foo:*:a", "foo:*:b"], store: "baz" });
    expect(await r().lrange("baz", 0, -1)).toEqual(["s1a", "s1b", "s2a", "s2b"]);
  });

  it("sort ro", async () => {
    await t.targetVersion("7.0.0", async () => {
      await r().rpush("bar", ["3", "1", "2"]);
      expect(await r().sortRo("bar")).toEqual(["1", "2", "3"]);
      expect(await r().sortRo("bar", { order: "desc", limit: [0, 2] })).toEqual(["3", "2"]);
    });
  });

  it("sort ro with get", async () => {
    await t.targetVersion("7.0.0", async () => {
      await r().set("foo:1", "s1");
      await r().set("foo:2", "s2");
      await r().rpush("bar", ["1", "2"]);
      expect(await r().sortRo("bar", { get: "foo:*", limit: [0, 1] })).toEqual(["s1"]);
      expect(await r().sortRo("bar", { get: "foo:*", limit: [0, 1], order: "desc alpha" })).toEqual(
        ["s2"],
      );
    });
  });

  it("sort ro with an array of gets", async () => {
    await t.targetVersion("7.0.0", async () => {
      await r().set("foo:1:a", "s1a");
      await r().set("foo:1:b", "s1b");
      await r().set("foo:2:a", "s2a");
      await r().set("foo:2:b", "s2b");
      await r().rpush("bar", ["1", "2"]);
      expect(await r().sortRo("bar", { get: ["foo:*:a", "foo:*:b"], limit: [0, 1] })).toEqual([
        ["s1a", "s1b"],
      ]);
      expect(
        await r().sortRo("bar", {
          get: ["foo:*:a", "foo:*:b"],
          limit: [0, 1],
          order: "desc alpha",
        }),
      ).toEqual([["s2a", "s2b"]]);
      expect(await r().sortRo("bar", { get: ["foo:*:a", "foo:*:b"] })).toEqual([
        ["s1a", "s1b"],
        ["s2a", "s2b"],
      ]);
    });
  });

  it("sort ro with by", async () => {
    await t.targetVersion("7.0.0", async () => {
      await r().rpush("bar", ["1", "2", "3"]);
      await r().set("weight_1", "30");
      await r().set("weight_2", "20");
      await r().set("weight_3", "10");
      expect(await r().sortRo("bar", { by: "weight_*" })).toEqual(["3", "2", "1"]);
      expect(await r().sortRo("bar", { by: "weight_*", get: ["#", "weight_*"] })).toEqual([
        ["3", "10"],
        ["2", "20"],
        ["1", "30"],
      ]);
    });
  });

  it("sort ro on missing key", async () => {
    await t.targetVersion("7.0.0", async () => {
      expect(await r().sortRo("missing")).toEqual([]);
    });
  });

  it("sort ro has no store option", async () => {
    await expect(async () => r().sortRo("bar", { store: "baz" } as object)).rejects.toThrow(
      ArgumentError,
    );
  });

  it("sort ro in pipeline", async () => {
    await t.targetVersion("7.0.0", async () => {
      await r().set("foo:1:a", "s1a");
      await r().set("foo:1:b", "s1b");
      await r().set("foo:2:a", "s2a");
      await r().set("foo:2:b", "s2b");
      await r().rpush("bar", ["2", "1"]);
      const [plain, sliced] = await r().pipelined((pipe) => {
        pipe.sortRo("bar");
        pipe.sortRo("bar", { get: ["foo:*:a", "foo:*:b"] });
      });

      expect(plain).toEqual(["1", "2"]);
      expect(sliced).toEqual([
        ["s1a", "s1b"],
        ["s2a", "s2b"],
      ]);
    });
  });
});
