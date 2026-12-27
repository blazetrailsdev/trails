import type { Redis } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises, type Generic } from "../helper.js";
import { beforeEach, expect, it } from "vitest";

export function Json(t: Generic): void {
  const r = () => t.r as Redis;
  beforeEach(async () => {
    await t.requireModule("ReJSON");
  });

  it("set returns ok", async () => {
    expect(await r().jsonSet("doc", "$", { a: 1 })).toBe("OK");
  });

  it("set with raw returns ok", async () => {
    expect(await r().jsonSet("doc", "$", '{"a":1}', { raw: true })).toBe("OK");
  });

  it("set with fpha types", () =>
    t.targetVersion("8.8", async () => {
      for (const type of ["bf16", "fp16", "fp32", "fp64"]) {
        await r().jsonDel("doc");

        expect(
          await r().jsonSet("doc", "$", [1.1, 2.2, 3.3], { fpha: type }),
          `expected OK for fpha: ${JSON.stringify(type)}`,
        ).toBe("OK");
        expect(((await r().jsonGet("doc", "$")) as unknown[])[0]).toBeInstanceOf(Array);
      }
    }));

  it("set with fpha accepts strings case insensitively", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().jsonSet("doc", "$", [1.5], { fpha: "FP32" })).toBe("OK");
      expect(await r().jsonSet("doc2", "$", [1.5], { fpha: "fp64" })).toBe("OK");
    }));

  it("set with nx and fpha", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().jsonSet("doc", "$", [1.5], { nx: true, fpha: "fp32" })).toBe(true);
      expect(await r().jsonSet("doc", "$", [2.5], { nx: true, fpha: "fp32" })).toBe(false);
    }));

  it("set with invalid fpha", async () => {
    const error = await assertRaises(ArgumentError, async () => {
      await r().jsonSet("doc", "$", [1.5], { fpha: "fp99" });
    });
    expect(error.message).toBe("fpha accepts only: BF16, FP16, FP32, FP64");
  });

  it("set and get whole document", async () => {
    const doc = { a: 1, nested: { b: 2 } };

    await r().jsonSet("doc", "$", doc);

    expect(await r().jsonGet("doc")).toEqual(doc);
  });

  it("set and get with array value", async () => {
    const value = [1, 2, ["a", "b"]];

    await r().jsonSet("doc", "$", value);

    expect(await r().jsonGet("doc")).toEqual(value);
  });

  it("set at nested path", async () => {
    await r().jsonSet("doc", "$", { a: 1, nested: { b: 2 } });

    await r().jsonSet("doc", "$.nested.b", 99);

    expect(await r().jsonGet("doc", "$.nested.b")).toEqual([99]);
  });

  it("get single path returns array of matches", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonGet("doc", "$.a")).toEqual([1]);
  });

  it("get multiple paths returns hash keyed by path", async () => {
    await r().jsonSet("doc", "$", { a: 1, nested: { b: 2 } });

    expect(await r().jsonGet("doc", "$.a", "$.nested.b")).toEqual({
      "$.a": [1],
      "$.nested.b": [2],
    });
  });

  it("get missing key returns nil", async () => {
    expect(await r().jsonGet("missing")).toBeNull();
  });

  it("set with nx on existing path returns false", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonSet("doc", "$.a", 2, { nx: true })).toBe(false);
    expect(await r().jsonGet("doc", "$.a")).toEqual([1]);
  });

  it("set with nx on missing path returns true", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonSet("doc", "$.b", 2, { nx: true })).toBe(true);
    expect(await r().jsonGet("doc", "$.b")).toEqual([2]);
  });

  it("set with xx on missing path returns false", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonSet("doc", "$.b", 2, { xx: true })).toBe(false);
    expect(((await r().jsonGet("doc", "$.b")) as unknown[])[0] ?? null).toBeNull();
  });

  it("set with both nx and xx raises", async () => {
    await expect(async () => {
      await r().jsonSet("doc", "$", { a: 1 }, { nx: true, xx: true });
    }).rejects.toThrow(ArgumentError);
  });

  it("set with raw passes encoded json through", async () => {
    await r().jsonSet("doc", "$", '{"a":1,"b":[2,3]}', { raw: true });

    expect(await r().jsonGet("doc")).toEqual({ a: 1, b: [2, 3] });
  });

  it("set without raw does not double encode a string", async () => {
    await r().jsonSet("doc", "$", "hello");

    expect(await r().jsonGet("doc")).toBe("hello");
  });

  it("get with raw returns unparsed json string", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonGet("doc", "$", { raw: true })).toBe('[{"a":1}]');
  });

  it("get with raw on missing key returns nil", async () => {
    expect(await r().jsonGet("missing", { raw: true })).toBeNull();
  });

  it("mget returns one value per key in order", async () => {
    await r().jsonSet("doc1", "$", { a: 1 });
    await r().jsonSet("doc2", "$", { a: 2 });

    expect(await r().jsonMget("doc1", "doc2", "missing", "$.a")).toEqual([[1], [2], null]);
  });

  it("mget accepts an array of keys", async () => {
    await r().jsonSet("doc1", "$", { a: 1 });
    await r().jsonSet("doc2", "$", { a: 2 });

    expect(await r().jsonMget(["doc1", "doc2"], "$.a")).toEqual([[1], [2]]);
  });

  it("mget returns empty match for missing path", async () => {
    await r().jsonSet("doc1", "$", { a: 1 });

    expect(await r().jsonMget("doc1", "$.nope")).toEqual([[]]);
  });

  it("mget with raw returns unparsed strings", async () => {
    await r().jsonSet("doc1", "$", { a: 1 });

    expect(await r().jsonMget("doc1", "$.a", { raw: true })).toEqual(["[1]"]);
  });

  it("del with path deletes matching values", async () => {
    await r().jsonSet("doc", "$", { a: 1, nested: { a: 2, b: 3 } });

    expect(await r().jsonDel("doc", "$..a")).toBe(2);
    expect(await r().jsonGet("doc")).toEqual({ nested: { b: 3 } });
  });

  it("del without path removes the key", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonDel("doc")).toBe(1);
    expect(await r().jsonGet("doc")).toBeNull();
  });

  it("del on missing path returns zero", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonDel("doc", "$.nope")).toBe(0);
  });

  it("forget deletes like del", async () => {
    await r().jsonSet("doc", "$", { a: 1, b: 2 });

    expect(await r().jsonForget("doc", "$.a")).toBe(1);
    expect(await r().jsonGet("doc")).toEqual({ b: 2 });
  });

  it("clear empties containers and zeroes numbers", async () => {
    await r().jsonSet("doc", "$", { obj: { a: 1 }, arr: [1, 2, 3], int: 42, str: "foo" });

    expect(await r().jsonClear("doc", "$.*")).toBe(3);
    expect(await r().jsonGet("doc")).toEqual({ obj: {}, arr: [], int: 0, str: "foo" });
  });

  it("clear on already cleared value returns zero", async () => {
    await r().jsonSet("doc", "$", { arr: [] });

    expect(await r().jsonClear("doc", "$.arr")).toBe(0);
  });

  it("merge creates key at root", async () => {
    expect(await r().jsonMerge("doc", "$", { a: 1 })).toBe("OK");
    expect(await r().jsonGet("doc")).toEqual({ a: 1 });
  });

  it("merge adds and updates fields", async () => {
    await r().jsonSet("doc", "$", { a: 2 });

    expect(await r().jsonMerge("doc", "$.b", 8)).toBe("OK");
    await r().jsonMerge("doc", "$.a", 3);
    expect(await r().jsonGet("doc")).toEqual({ a: 3, b: 8 });
  });

  it("merge with null deletes a field", async () => {
    await r().jsonSet("doc", "$", { a: 2, b: 3 });

    await r().jsonMerge("doc", "$", { a: null });
    expect(await r().jsonGet("doc")).toEqual({ b: 3 });
  });

  it("merge replaces an existing array", async () => {
    await r().jsonSet("doc", "$", { a: [2, 4, 6] });

    await r().jsonMerge("doc", "$.a", [10, 12]);
    expect(await r().jsonGet("doc")).toEqual({ a: [10, 12] });
  });

  it("merge with raw value", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    await r().jsonMerge("doc", "$.b", "[1,2]", { raw: true });
    expect(await r().jsonGet("doc")).toEqual({ a: 1, b: [1, 2] });
  });

  it("arrappend appends values and returns new length", async () => {
    await r().jsonSet("doc", "$", { colors: ["black", "silver"] });

    expect(await r().jsonArrappend("doc", "$.colors", "blue", "red")).toEqual([4]);
    expect(await r().jsonGet("doc", "$.colors")).toEqual([["black", "silver", "blue", "red"]]);
  });

  it("arrappend with raw values", async () => {
    await r().jsonSet("doc", "$", { a: [1] });

    expect(await r().jsonArrappend("doc", "$.a", "2", "3", { raw: true })).toEqual([3]);
    expect(await r().jsonGet("doc", "$.a")).toEqual([[1, 2, 3]]);
  });

  it("arrappend on non array match returns nil", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonArrappend("doc", "$.a", "x")).toEqual([null]);
  });

  it("arrindex finds a scalar", async () => {
    await r().jsonSet("doc", "$", { colors: ["black", "silver", "blue"] });

    expect(await r().jsonArrindex("doc", "$.colors", "silver")).toEqual([1]);
  });

  it("arrindex returns minus one when absent", async () => {
    await r().jsonSet("doc", "$", { colors: ["black"] });

    expect(await r().jsonArrindex("doc", "$.colors", "gold")).toEqual([-1]);
  });

  it("arrindex with start restricts the search", async () => {
    await r().jsonSet("doc", "$", { colors: ["black", "silver", "black"] });

    expect(await r().jsonArrindex("doc", "$.colors", "black", { start: 1 })).toEqual([2]);
  });

  it("arrinsert inserts values and returns new length", async () => {
    await r().jsonSet("doc", "$", { colors: ["black", "blue"] });

    expect(await r().jsonArrinsert("doc", "$.colors", 1, "silver", "gold")).toEqual([4]);
    expect(await r().jsonGet("doc", "$.colors")).toEqual([["black", "silver", "gold", "blue"]]);
  });

  it("arrinsert with a negative index", async () => {
    await r().jsonSet("doc", "$", { c: [1, 2, 3] });

    await r().jsonArrinsert("doc", "$.c", -1, 9);
    expect(await r().jsonGet("doc", "$.c")).toEqual([[1, 2, 9, 3]]);
  });

  it("arrlen returns the length", async () => {
    await r().jsonSet("doc", "$", { colors: ["a", "b", "c"] });

    expect(await r().jsonArrlen("doc", "$.colors")).toEqual([3]);
  });

  it("arrlen on missing path returns no matches", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonArrlen("doc", "$.nope")).toEqual([]);
  });

  it("arrlen on non array match returns nil", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonArrlen("doc", "$.a")).toEqual([null]);
  });

  it("arrpop without index pops the last element", async () => {
    await r().jsonSet("doc", "$", { c: [1, 2, 3] });

    expect(await r().jsonArrpop("doc", "$.c")).toEqual([3]);
    expect(await r().jsonGet("doc", "$.c")).toEqual([[1, 2]]);
  });

  it("arrpop with an index", async () => {
    await r().jsonSet("doc", "$", { c: ["x", "y", "z"] });

    expect(await r().jsonArrpop("doc", "$.c", 0)).toEqual(["x"]);
  });

  it("arrpop with raw returns unparsed strings", async () => {
    await r().jsonSet("doc", "$", { c: ["x", "y"] });

    expect(await r().jsonArrpop("doc", "$.c", { raw: true })).toEqual(['"y"']);
  });

  it("arrpop with index but no path raises", async () => {
    await expect(async () => {
      await r().jsonArrpop("doc", null, 0);
    }).rejects.toThrow(ArgumentError);
  });

  it("arrtrim keeps the range and returns new length", async () => {
    await r().jsonSet("doc", "$", { c: [1, 2, 3, 4, 5] });

    expect(await r().jsonArrtrim("doc", "$.c", 1, 3)).toEqual([3]);
    expect(await r().jsonGet("doc", "$.c")).toEqual([[2, 3, 4]]);
  });

  it("arrappend with legacy path returns an integer", async () => {
    await r().jsonSet("doc", "$", { colors: ["black"] });

    expect(await r().jsonArrappend("doc", ".colors", "silver")).toBe(2);
  });

  it("arrindex with legacy path returns an integer", async () => {
    await r().jsonSet("doc", "$", { colors: ["black", "silver"] });

    expect(await r().jsonArrindex("doc", ".colors", "silver")).toBe(1);
  });

  it("arrinsert with legacy path returns an integer", async () => {
    await r().jsonSet("doc", "$", { colors: ["black", "blue"] });

    expect(await r().jsonArrinsert("doc", ".colors", 1, "silver")).toBe(3);
  });

  it("arrlen with legacy path returns an integer", async () => {
    await r().jsonSet("doc", "$", { colors: ["a", "b", "c"] });

    expect(await r().jsonArrlen("doc", ".colors")).toBe(3);
  });

  it("arrpop with legacy path returns a single value", async () => {
    await r().jsonSet("doc", "$", { colors: ["black", "silver"] });

    expect(await r().jsonArrpop("doc", ".colors")).toBe("silver");
  });

  it("arrtrim with legacy path returns an integer", async () => {
    await r().jsonSet("doc", "$", { c: [1, 2, 3, 4] });

    expect(await r().jsonArrtrim("doc", ".c", 1, 2)).toBe(2);
  });

  it("numincrby with jsonpath returns an array", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonNumincrby("doc", "$.a", 2)).toEqual([3]);
  });

  it("numincrby with legacy path returns a scalar", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonNumincrby("doc", ".a", 2)).toBe(3);
  });

  it("numincrby increments a float", async () => {
    await r().jsonSet("doc", "$", { a: 2.5 });

    expect(await r().jsonNumincrby("doc", "$.a", 0.5)).toEqual([3.0]);
  });

  it("numincrby on non numeric match yields nil", async () => {
    await r().jsonSet("doc", "$", { a: "x" });

    expect(await r().jsonNumincrby("doc", "$.a", 1)).toEqual([null]);
  });

  it("type with jsonpath returns an array of type strings", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonType("doc", "$.a")).toEqual(["integer"]);
  });

  it("type with legacy path returns a single type string", async () => {
    await r().jsonSet("doc", "$", { s: "x" });

    expect(await r().jsonType("doc", ".s")).toBe("string");
  });

  it("type without a path returns the root type", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonType("doc")).toBe("object");
  });

  it("type on a missing path returns no matches", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonType("doc", "$.zzz")).toEqual([]);
  });

  it("objkeys with jsonpath returns an array of key arrays", async () => {
    await r().jsonSet("doc", "$", { obj: { b: 2, c: 1 } });

    expect(await r().jsonObjkeys("doc", "$.obj")).toEqual([["b", "c"]]);
  });

  it("objkeys with legacy path returns a key array", async () => {
    await r().jsonSet("doc", "$", { obj: { b: 2, c: 1 } });

    expect(await r().jsonObjkeys("doc", ".obj")).toEqual(["b", "c"]);
  });

  it("objkeys on non object match yields nil", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonObjkeys("doc", "$.a")).toEqual([null]);
  });

  it("objlen with jsonpath returns an array", async () => {
    await r().jsonSet("doc", "$", { obj: { b: 2, c: 1 } });

    expect(await r().jsonObjlen("doc", "$.obj")).toEqual([2]);
  });

  it("objlen with legacy path returns an integer", async () => {
    await r().jsonSet("doc", "$", { obj: { b: 2, c: 1 } });

    expect(await r().jsonObjlen("doc", ".obj")).toBe(2);
  });

  it("strlen with jsonpath returns an array", async () => {
    await r().jsonSet("doc", "$", { s: "foo" });

    expect(await r().jsonStrlen("doc", "$.s")).toEqual([3]);
  });

  it("strlen with legacy path returns an integer", async () => {
    await r().jsonSet("doc", "$", { s: "foo" });

    expect(await r().jsonStrlen("doc", ".s")).toBe(3);
  });

  it("strappend appends and returns new length", async () => {
    await r().jsonSet("doc", "$", { s: "foo" });

    expect(await r().jsonStrappend("doc", "$.s", "bar")).toEqual([6]);
    expect(await r().jsonGet("doc", "$.s")).toEqual(["foobar"]);
  });

  it("strappend with legacy path returns an integer", async () => {
    await r().jsonSet("doc", "$", { s: "foo" });

    expect(await r().jsonStrappend("doc", ".s", "bar")).toBe(6);
  });

  it("strappend with raw value", async () => {
    await r().jsonSet("doc", "$", { s: "foo" });

    expect(await r().jsonStrappend("doc", "$.s", '"X"', { raw: true })).toEqual([4]);
    expect(await r().jsonGet("doc", "$.s")).toEqual(["fooX"]);
  });

  it("toggle flips a boolean", async () => {
    await r().jsonSet("doc", "$", { flag: true });

    expect(await r().jsonToggle("doc", "$.flag")).toEqual([0]);
    expect(await r().jsonToggle("doc", "$.flag")).toEqual([1]);
  });

  it("toggle on non boolean match yields nil", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    expect(await r().jsonToggle("doc", "$.a")).toEqual([null]);
  });

  it("debug memory without a path returns an integer", async () => {
    await r().jsonSet("doc", "$", { a: 1, obj: { b: 2 } });

    expect(await r().jsonDebugMemory("doc")).toBeTypeOf("number");
  });

  it("debug memory with jsonpath returns an array", async () => {
    await r().jsonSet("doc", "$", { obj: { b: 2 } });

    const result = (await r().jsonDebugMemory("doc", "$.obj")) as number[];
    expect(result).toBeInstanceOf(Array);
    expect(result[0]).toBeTypeOf("number");
  });

  it("debug memory with legacy path returns an integer", async () => {
    await r().jsonSet("doc", "$", { obj: { b: 2 } });

    expect(await r().jsonDebugMemory("doc", ".obj")).toBeTypeOf("number");
  });

  it("debug memory on missing key returns zero", async () => {
    expect(await r().jsonDebugMemory("missing")).toBe(0);
  });
}
