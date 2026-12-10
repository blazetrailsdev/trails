import { describe, expect, it } from "vitest";
import { include } from "../lib/include.js";
import { TSort } from "../lib/tsort.js";

class TSortHash extends Map<number, number[]> {
  declare tsort: TSort<number>["tsort"];
  declare stronglyConnectedComponents: TSort<number>["stronglyConnectedComponents"];

  tsortEachNode(block: (node: number) => unknown): void {
    for (const key of this.keys()) block(key);
  }

  tsortEachChild(node: number, block: (child: number) => unknown): void {
    this.get(node)!.forEach(block);
  }
}
include(TSortHash, TSort);

class TSortArray extends Array<number[]> {
  declare stronglyConnectedComponents: TSort<number>["stronglyConnectedComponents"];

  tsortEachNode(block: (node: number) => unknown): void {
    this.forEach((_, i) => block(i));
  }

  tsortEachChild(node: number, block: (child: number) => unknown): void {
    this[node].forEach(block);
  }
}
include(TSortArray, TSort);

const sorted = (sccs: number[][]): number[][] => sccs.map((nodes) => [...nodes].sort());

describe("TSortTest", () => {
  it("test_dag", () => {
    const h = new TSortHash([
      [1, [2, 3]],
      [2, [3]],
      [3, []],
    ]);
    expect(h.tsort()).toEqual([3, 2, 1]);
    expect(h.stronglyConnectedComponents()).toEqual([[3], [2], [1]]);
  });

  it("test_cycle", () => {
    const h = new TSortHash([
      [1, [2]],
      [2, [3, 4]],
      [3, [2]],
      [4, []],
    ]);
    expect(sorted(h.stronglyConnectedComponents())).toEqual([[4], [2, 3], [1]]);
    expect(() => h.tsort()).toThrow(TSort.Cyclic);
  });

  it("test_array", () => {
    let a = TSortArray.of([1], [0], [0], [2]) as TSortArray;
    expect(sorted(a.stronglyConnectedComponents())).toEqual([[0, 1], [2], [3]]);

    a = TSortArray.of([], [0]) as TSortArray;
    expect(sorted(a.stronglyConnectedComponents())).toEqual([[0], [1]]);
  });

  it("test_s_tsort", () => {
    let g = new Map<number, number[]>([
      [1, [2, 3]],
      [2, [4]],
      [3, [2, 4]],
      [4, []],
    ]);
    const eachNode = (b: (n: number) => unknown) => [...g.keys()].forEach((k) => b(k));
    const eachChild = (n: number, b: (n: number) => unknown) => g.get(n)!.forEach((c) => b(c));
    expect(TSort.tsort(eachNode, eachChild)).toEqual([4, 2, 3, 1]);
    g = new Map([
      [1, [2]],
      [2, [3, 4]],
      [3, [2]],
      [4, []],
    ]);
    expect(() => TSort.tsort(eachNode, eachChild)).toThrow(TSort.Cyclic);
  });

  it("test_s_tsort_each", () => {
    const g = new Map<number, number[]>([
      [1, [2, 3]],
      [2, [4]],
      [3, [2, 4]],
      [4, []],
    ]);
    const eachNode = (b: (n: number) => unknown) => [...g.keys()].forEach((k) => b(k));
    const eachChild = (n: number, b: (n: number) => unknown) => g.get(n)!.forEach((c) => b(c));
    let r: unknown[] = [];
    TSort.tsortEach<number>(eachNode, eachChild, (n) => r.push(n));
    expect(r).toEqual([4, 2, 3, 1]);

    r = TSort.tsortEach<number>(eachNode, eachChild)
      .toA()
      .map((n) => String(n));
    expect(r).toEqual(["4", "2", "3", "1"]);
  });

  it("test_s_strongly_connected_components", () => {
    let g = new Map<number, number[]>([
      [1, [2, 3]],
      [2, [4]],
      [3, [2, 4]],
      [4, []],
    ]);
    const eachNode = (b: (n: number) => unknown) => [...g.keys()].forEach((k) => b(k));
    const eachChild = (n: number, b: (n: number) => unknown) => g.get(n)!.forEach((c) => b(c));
    expect(TSort.stronglyConnectedComponents(eachNode, eachChild)).toEqual([[4], [2], [3], [1]]);
    g = new Map([
      [1, [2]],
      [2, [3, 4]],
      [3, [2]],
      [4, []],
    ]);
    expect(TSort.stronglyConnectedComponents(eachNode, eachChild)).toEqual([[4], [2, 3], [1]]);
  });

  it("test_s_each_strongly_connected_component", () => {
    let g = new Map<number, number[]>([
      [1, [2, 3]],
      [2, [4]],
      [3, [2, 4]],
      [4, []],
    ]);
    const eachNode = (b: (n: number) => unknown) => [...g.keys()].forEach((k) => b(k));
    const eachChild = (n: number, b: (n: number) => unknown) => g.get(n)!.forEach((c) => b(c));
    let r: unknown[] = [];
    TSort.eachStronglyConnectedComponent<number>(eachNode, eachChild, (scc) => r.push(scc));
    expect(r).toEqual([[4], [2], [3], [1]]);
    g = new Map([
      [1, [2]],
      [2, [3, 4]],
      [3, [2]],
      [4, []],
    ]);
    r = [];
    TSort.eachStronglyConnectedComponent<number>(eachNode, eachChild, (scc) => r.push(scc));
    expect(r).toEqual([[4], [2, 3], [1]]);

    r = TSort.eachStronglyConnectedComponent<number>(eachNode, eachChild)
      .toA()
      .map((scc) => scc.map(String));
    expect(r).toEqual([["4"], ["2", "3"], ["1"]]);
  });

  it("test_s_each_strongly_connected_component_from", () => {
    const g = new Map<number, number[]>([
      [1, [2]],
      [2, [3, 4]],
      [3, [2]],
      [4, []],
    ]);
    const eachChild = (n: number, b: (n: number) => unknown) => g.get(n)!.forEach((c) => b(c));
    let r: unknown[] = [];
    TSort.eachStronglyConnectedComponentFrom<number>(1, eachChild, (scc) => r.push(scc));
    expect(r).toEqual([[4], [2, 3], [1]]);

    r = (
      TSort.eachStronglyConnectedComponentFrom<number>(1, eachChild) as {
        toA(): number[][];
      }
    )
      .toA()
      .map((scc) => scc.map(String));
    expect(r).toEqual([["4"], ["2", "3"], ["1"]]);
  });
});
