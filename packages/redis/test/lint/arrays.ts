import { CommandError } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { expect, it } from "vitest";
import type { Generic } from "../helper.js";

export function Arrays(t: Generic): void {
  const r = () => t.r;
  it("arset", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().arset("foo", 0, "s1")).toBe(1);
      expect(await r().arset("foo", 1, "s2")).toBe(1);
    }));

  it("arset with multiple values", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().arset("foo", 0, "s1", "s2", "s3")).toBe(3);
    }));

  it("arset counts only new slots", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().arset("foo", 0, "s1", "s2")).toBe(2);
      expect(await r().arset("foo", 1, "s2b")).toBe(0);
      expect(await r().arset("foo", 1, "s2c", "s3")).toBe(1);
    }));

  it("arset past the end leaves a gap", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().arset("foo", 0, "s1")).toBe(1);
      expect(await r().arset("foo", 3, "s4")).toBe(1);
    }));

  it("arset with negative index", () =>
    t.targetVersion("8.8", async () => {
      await expect(r().arset("foo", -1, "s1")).rejects.toThrow(CommandError);
      await expect(r().arset("foo", -1, "s1")).rejects.toThrow(/invalid array index/i);
    }));

  it("arset coerces index", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().arset("foo", "0", "s1")).toBe(1);
      expect(() => r().arset("foo", null, "s1")).toThrow(TypeError);
      expect(() => r().arset("foo", "first", "s1")).toThrow(ArgumentError);
    }));

  it("arget", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1", "s2");

      expect(await r().arget("foo", 0)).toBe("s1");
      expect(await r().arget("foo", 1)).toBe("s2");
    }));

  it("arget on missing key", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().arget("foo", 0)).toBeNull();
    }));

  it("arget on missing index", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1");
      expect(await r().arget("foo", 9)).toBeNull();

      await r().arset("foo", 2, "s3");

      expect(await r().arget("foo", 1)).toBeNull();
    }));

  it("arget with negative index", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1");
      await expect(r().arget("foo", -1)).rejects.toThrow(CommandError);
      await expect(r().arget("foo", -1)).rejects.toThrow(/invalid array index/i);
    }));

  it("armset", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().armset("foo", 0, "s1", 5, "s6")).toBe(2);
      expect(await r().arget("foo", 0)).toBe("s1");
      expect(await r().arget("foo", 5)).toBe("s6");
    }));

  it("armset counts only new slots", () =>
    t.targetVersion("8.8", async () => {
      await r().armset("foo", 0, "s1", 5, "s6");

      expect(await r().armset("foo", 0, "s1b", 1, "s2")).toBe(1);
    }));

  it("armset with hash", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().armset("foo", { 0: "s1", 5: "s6" })).toBe(2);
      expect(await r().arget("foo", 5)).toBe("s6");
    }));

  it("armset with arrays", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().armset("foo", [0, "s1", 5, "s6"])).toBe(2);
      expect(await r().armset("bar", [0, "s1"], [5, "s6"])).toBe(2);
      expect(await r().arget("bar", 5)).toBe("s6");
    }));

  it("armset with invalid args", () =>
    t.targetVersion("8.8", async () => {
      expect(() => r().armset("foo")).toThrow(ArgumentError);
      expect(() => r().armset("foo", 0, "s1", 1)).toThrow(ArgumentError);
    }));

  it("armget", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1", "s2", "s3");

      expect(await r().armget("foo", 2, 0)).toEqual(["s3", "s1"]);
    }));

  it("armget on missing key and indices", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().armget("foo", 0, 1)).toEqual([null, null]);

      await r().arset("foo", 0, "s1");

      expect(await r().armget("foo", 0, 9)).toEqual(["s1", null]);
    }));

  it("argetrange", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1");
      await r().arset("foo", 2, "s3");

      expect(await r().argetrange("foo", 0, 2)).toEqual(["s1", null, "s3"]);
    }));

  it("argetrange reversed", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1", "s2", "s3");

      expect(await r().argetrange("foo", 2, 0)).toEqual(["s3", "s2", "s1"]);
    }));

  it("argetrange on missing key", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().argetrange("foo", 0, 2)).toEqual([null, null, null]);
    }));

  it("arlen", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1");
      await r().arset("foo", 3, "s4");

      expect(await r().arlen("foo")).toBe(4);
      expect(await r().arlen("bar")).toBe(0);
    }));

  it("arcount", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1");
      await r().arset("foo", 3, "s4");

      expect(await r().arcount("foo")).toBe(2);
      expect(await r().arcount("bar")).toBe(0);
    }));

  it("ardel", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1", "s2", "s3");

      expect(await r().ardel("foo", 0, 2)).toBe(2);
      expect(await r().arget("foo", 0)).toBeNull();
      expect(await r().arget("foo", 1)).toBe("s2");
    }));

  it("ardel on missing index", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1");

      expect(await r().ardel("foo", 9)).toBe(0);
    }));

  it("ardelrange", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1", "s2", "s3", "s4", "s5", "s6");

      expect(await r().ardelrange("foo", 0, 1, 4, 5)).toBe(4);
      expect(await r().arcount("foo")).toBe(2);
    }));

  it("ardelrange with reversed range", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1", "s2", "s3");

      expect(await r().ardelrange("foo", 1, 0)).toBe(2);
    }));

  it("ardelrange on missing key and invalid args", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().ardelrange("foo", 0, 9)).toBe(0);
      expect(() => r().ardelrange("foo")).toThrow(ArgumentError);
      expect(() => r().ardelrange("foo", 0, 1, 2)).toThrow(ArgumentError);
    }));

  it("arinsert", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().arinsert("foo", "s1", "s2", "s3")).toBe(2);
      expect(await r().argetrange("foo", 0, 2)).toEqual(["s1", "s2", "s3"]);
      expect(await r().arinsert("foo", "s4")).toBe(3);
    }));

  it("arseek repositions the insert cursor", () =>
    t.targetVersion("8.8", async () => {
      await r().arinsert("foo", "s1", "s2", "s3");

      expect(await r().arseek("foo", 1)).toBe(true);
      expect(await r().arnext("foo")).toBe(1);
      expect(await r().arinsert("foo", "s2b")).toBe(1);
      expect(await r().arget("foo", 1)).toBe("s2b");
    }));

  it("arseek on missing key", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().arseek("foo", 1)).toBe(false);
    }));

  it("arnext", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().arnext("foo")).toBe(0);

      await r().arinsert("foo", "s1", "s2");

      expect(await r().arnext("foo")).toBe(2);
    }));

  it("arlastitems", () =>
    t.targetVersion("8.8", async () => {
      await r().arinsert("foo", "s1", "s2", "s3", "s4");

      expect(await r().arlastitems("foo", 2)).toEqual(["s3", "s4"]);
    }));

  it("arlastitems reversed", () =>
    t.targetVersion("8.8", async () => {
      await r().arinsert("foo", "s1", "s2", "s3", "s4");

      expect(await r().arlastitems("foo", 2, { rev: true })).toEqual(["s4", "s3"]);
    }));

  it("arlastitems with count greater than size", () =>
    t.targetVersion("8.8", async () => {
      await r().arinsert("foo", "s1", "s2");

      expect(await r().arlastitems("foo", 99)).toEqual(["s1", "s2"]);
    }));

  it("arring", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().arring("foo", 3, "s1", "s2")).toBe(1);
      expect(await r().argetrange("foo", 0, 1)).toEqual(["s1", "s2"]);
    }));

  it("arring wraps around", () =>
    t.targetVersion("8.8", async () => {
      await r().arring("foo", 3, "s1", "s2", "s3");

      expect(await r().arring("foo", 3, "s4")).toBe(0);
      expect(await r().argetrange("foo", 0, 2)).toEqual(["s4", "s2", "s3"]);
    }));

  it("arring truncates when size shrinks", () =>
    t.targetVersion("8.8", async () => {
      await r().arring("foo", 5, "s1", "s2", "s3", "s4");
      await r().arring("foo", 2, "s5");

      expect(await r().arlen("foo")).toBe(2);
    }));

  it("arscan", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1");
      await r().arset("foo", 3, "s4");

      expect(await r().arscan("foo", 0, 9)).toEqual([
        [0, "s1"],
        [3, "s4"],
      ]);
    }));

  it("arscan reversed", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1");
      await r().arset("foo", 3, "s4");

      expect(await r().arscan("foo", 9, 0)).toEqual([
        [3, "s4"],
        [0, "s1"],
      ]);
    }));

  it("arscan with limit", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1", "s2", "s3");

      expect(await r().arscan("foo", 0, 9, { limit: 2 })).toEqual([
        [0, "s1"],
        [1, "s2"],
      ]);
    }));

  it("arscan on missing key", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().arscan("foo", 0, 9)).toEqual([]);
    }));

  it("zero limit is sent and rejected by the server", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1");

      await expect(r().arscan("foo", 0, 9, { limit: 0 })).rejects.toThrow(CommandError);
      await expect(r().arscan("foo", 0, 9, { limit: 0 })).rejects.toThrow(
        /LIMIT must be positive/i,
      );
      await expect(r().argrep("foo", 0, 9, { match: "s", limit: 0 })).rejects.toThrow(CommandError);
    }));

  it("argrep with exact predicate", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "apple", "banana", "cherry");

      expect(await r().argrep("foo", 0, 9, { exact: "apple" })).toEqual([0]);
    }));

  it("argrep with match predicate", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "apple", "banana", "cherry");

      expect(await r().argrep("foo", 0, 9, { match: "an" })).toEqual([1]);
    }));

  it("argrep with glob predicate", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "apple", "banana", "cherry");

      expect(await r().argrep("foo", 0, 9, { glob: "a*e" })).toEqual([0]);
    }));

  it("argrep with re predicate", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "apple", "banana", "cherry");

      expect(await r().argrep("foo", 0, 9, { re: "^ap+le$" })).toEqual([0]);
    }));

  it("argrep with nocase", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "apple", "APPLE");

      expect(await r().argrep("foo", 0, 9, { exact: "Apple", nocase: true })).toEqual([0, 1]);
    }));

  it("argrep with values", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "apple", "banana");

      expect(await r().argrep("foo", 0, 9, { exact: "apple", withValues: true })).toEqual([
        [0, "apple"],
      ]);
    }));

  it("argrep with limit", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s", "s", "s");

      expect(await r().argrep("foo", 0, 9, { exact: "s", limit: 2 })).toEqual([0, 1]);
    }));

  it("argrep with multiple predicates", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "apple", "banana", "cherry");

      expect(await r().argrep("foo", 0, 9, { exact: ["apple", "banana"], logic: "or" })).toEqual([
        0, 1,
      ]);
      expect(await r().argrep("foo", 0, 9, { match: ["a", "p"], logic: "and" })).toEqual([0]);
      expect(() => r().argrep("foo", 0, 9, { match: "a", logic: "xor" })).toThrow(ArgumentError);
    }));

  it("argrep reversed and missing key", () =>
    t.targetVersion("8.8", async () => {
      expect(await r().argrep("foo", 0, 9, { match: "a" })).toEqual([]);

      await r().arset("foo", 0, "apple", "avocado");

      expect(await r().argrep("foo", 9, 0, { match: "a" })).toEqual([1, 0]);
    }));

  it("argrep with full range sentinels", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "apple", "banana");

      expect(await r().argrep("foo", "-", "+", { match: "a" })).toEqual([0, 1]);
      expect(() => r().argrep("foo", "first", "+", { match: "a" })).toThrow(ArgumentError);
    }));

  it("arop numeric operations", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "1", "2", "3");

      expect(await r().arop("foo", 0, 2, "sum")).toBe(6.0);
      expect(await r().arop("foo", 0, 2, "min")).toBe(1.0);
      expect(await r().arop("foo", 0, 2, "max")).toBe(3.0);
    }));

  it("arop bitwise operations", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "1", "2", "3");

      expect(await r().arop("foo", 0, 2, "and")).toBe(0);
      expect(await r().arop("foo", 0, 2, "or")).toBe(3);
      expect(await r().arop("foo", 0, 2, "xor")).toBe(0);
    }));

  it("arop match and used", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "1", "2", "2");

      expect(await r().arop("foo", 0, 2, "match", { value: "2" })).toBe(2);
      expect(await r().arop("foo", 0, 2, "used")).toBe(3);
      expect(() => r().arop("foo", 0, 2, "match")).toThrow(ArgumentError);
    }));

  it("arop skips non numeric values", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "1", "abc", "3");

      expect(await r().arop("foo", 0, 2, "sum")).toBe(4.0);
    }));

  it("arop on empty range", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "1");

      expect(await r().arop("foo", 5, 9, "sum")).toBeNull();
    }));

  it("arinfo", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1", "s2");

      const info = await r().arinfo("foo");

      expect(info).toBeTypeOf("object");
      expect(info["count"]).toBe(2);
      expect(info["len"]).toBe(2);
      expect(Object.hasOwn(info, "next-insert-index")).toBe(true);
      expect(Object.hasOwn(info, "slices")).toBe(true);
    }));

  it("arinfo full", () =>
    t.targetVersion("8.8", async () => {
      await r().arset("foo", 0, "s1");

      const info = await r().arinfo("foo", { full: true });

      expect(Object.hasOwn(info, "dense-slices")).toBe(true);
      expect(Object.hasOwn(info, "sparse-slices")).toBe(true);
      for (const field of ["avg-dense-size", "avg-dense-fill", "avg-sparse-size"]) {
        expect(info[field], `expected ${field} to be a Float`).toBeTypeOf("number");
      }
    }));

  it("arinfo on missing key", () =>
    t.targetVersion("8.8", async () => {
      await expect(r().arinfo("foo")).rejects.toThrow(CommandError);
      await expect(r().arinfo("foo")).rejects.toThrow(/no such key/i);
    }));
}
