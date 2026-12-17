import { describe, expect, it } from "vitest";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { OrderedHash } from "../lib/ordered-hash.js";

describe("OrderedHash", () => {
  it("inspects as Hash does", () => {
    const hash = new OrderedHash<string, number | null>([
      [":a", null],
      ["b", 1],
    ]);
    expect(rbInspect(hash)).toBe('{:a=>nil, "b"=>1}');
  });
});
