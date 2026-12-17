import { describe, it, expect } from "vitest";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { OrderedHash } from "../lib/ordered-hash.js";

describe("OrderedHash !omap", () => {
  it("round-trips a non-String key through YAML", () => {
    const orderedHash = new OrderedHash<number, string>([
      [1, "a"],
      [2, "b"],
    ]);
    const yaml = YAML.dump(orderedHash);
    expect(yaml).toBe("--- !omap\n- 1: a\n- 2: b\n");
    expect([...(YAML.unsafeLoad(yaml) as OrderedHash<number, string>)]).toEqual([
      [1, "a"],
      [2, "b"],
    ]);
  });

  it("raises for a !!omap once its builtin type is registered, as Ruby does", () => {
    expect(() => YAML.unsafeLoad("--- !!omap\n- two: b\n")).toThrow(
      "wrong element type String at 0 (expected array)",
    );
  });
});

describe("OrderedHash", () => {
  it("inspects as Hash does", () => {
    const hash = new OrderedHash<string, number | null>([
      [":a", null],
      ["b", 1],
    ]);
    expect(rbInspect(hash)).toBe('{:a=>nil, "b"=>1}');
  });
});
