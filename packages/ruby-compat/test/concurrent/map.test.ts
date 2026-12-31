import { describe, expect, it } from "vitest";
import { block } from "../../lib/hash.js";
import { Concurrent } from "../../lib/concurrent/map.js";

describe("Concurrent::Map", () => {
  it("fetch_or_store stores the block's value, or the default value, once per eql? key", () => {
    const map = new Concurrent.Map<unknown[], number>();
    let calls = 0;
    const compute = block(() => ++calls);
    expect(map.fetchOrStore([1, "a"], compute)).toBe(1);
    expect(map.fetchOrStore([1, "a"], compute)).toBe(1);
    expect(map.fetchOrStore([2, "a"], 7)).toBe(7);
    expect(map.size()).toBe(2);
  });

  it("fetch_or_store, compute_if_absent and compute_if_present read a stored nil as present", () => {
    const map = new Concurrent.Map<string, number | null>();
    map.set("a", null);
    expect(map.fetchOrStore("a", 1)).toBeNull();
    expect(map.computeIfAbsent("a", () => 1)).toBeNull();
    expect(map.computeIfPresent("a", (storedValue) => (storedValue === null ? 2 : 3))).toBe(2);
    expect(map.computeIfPresent("b", () => 1)).toBeNull();
    expect(map.size()).toBe(1);
  });

  it("put_if_absent answers nil and stores when the key is absent, else the previous value", () => {
    const map = new Concurrent.Map<string, number>();
    expect(map.putIfAbsent("a", 1)).toBeNull();
    expect(map.putIfAbsent("a", 2)).toBe(1);
    expect(map.get("a")).toBe(1);
  });

  it("[] runs the default proc for a missing key only", () => {
    const map = new Concurrent.Map<string, string>(null, (h, key) => h.fetchOrStore(key, "A"));
    expect([map.get("a"), map.size()]).toEqual(["A", 1]);
    expect(new Concurrent.Map<string, string>().get("a")).toBeUndefined();
  });

  it("[] answers a stored nil or false without running the default proc", () => {
    const map = new Concurrent.Map<string, boolean | null>(null, () => true);
    map.set("nil", null);
    map.set("false", false);
    expect([map.get("nil"), map.get("false"), map.get("missing")]).toEqual([null, false, true]);
  });

  it("delete answers the removed value, or nil, and a nil from compute_if_present deletes", () => {
    const map = new Concurrent.Map<string, number>();
    map.set("a", 0);
    expect([map.delete("a"), map.delete("a"), map.size()]).toEqual([0, null, 0]);
    map.set("b", 1);
    expect([map.computeIfPresent("b", () => null), map.size()]).toEqual([null, 0]);
  });

  it("[]= stores under the key; keys, values and each_value walk the pairs in insertion order", () => {
    const map = new Concurrent.Map<string, number>({ initialCapacity: 2 });
    expect(map.set("a", 1)).toBe(1);
    map.set("b", 2);
    expect([map.isEmpty(), new Concurrent.Map().isEmpty()]).toEqual([false, true]);
    expect([map.keys(), map.values()]).toEqual([
      ["a", "b"],
      [1, 2],
    ]);
    const seen: number[] = [];
    expect(
      map.eachValue((value) => {
        seen.push(value);
        map.set("c", 3);
      }),
    ).toBe(map);
    expect(seen).toEqual([1, 2]);
  });
});
