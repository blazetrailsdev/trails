import { describe, expect, it } from "vitest";
import { rbModName } from "../lib/object.js";
import { TSort } from "../lib/tsort.js";
import { Hash } from "../lib/hash.js";

describe("TSort (trails)", () => {
  it("names TSort and TSort::Cyclic by their Ruby paths", () => {
    expect(rbModName(TSort)).toBe("TSort");
    expect(rbModName(TSort.Cyclic)).toBe("TSort::Cyclic");
  });

  it("keys id_map by eql?, so value-equal nodes are one node", () => {
    const g = new Hash<number[], number[][]>();
    g.set([1], [[2]]);
    g.set([2], []);
    const eachNode = (b: (n: number[]) => unknown) => g.forEach((_, k) => b(k));
    const eachChild = (n: number[], b: (n: number[]) => unknown) => g.get(n)!.forEach((c) => b(c));
    expect(TSort.tsort(eachNode, eachChild)).toEqual([[2], [1]]);
  });
});
