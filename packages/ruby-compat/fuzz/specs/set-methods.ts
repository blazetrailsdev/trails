import { rbInspect } from "../../lib/object.js";
import { Set as RbSet } from "../../lib/set.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

type S = RbSet<unknown>;
const dup = (s: S) => new RbSet<unknown>(s);

const METHODS: Record<string, [(s: S, t: S) => unknown, string]> = {
  new: [(s) => new RbSet([...s, ...s]), "Set.new(s.to_a + s.to_a)"],
  to_a: [(s) => [...s], "s.to_a"],
  inspect: [(s) => rbInspect(s), "s.inspect"],
  eq: [(s, t) => s.equals(t), "s == t"],
  union: [(s, t) => s.union(t), "s | t"],
  difference: [(s, t) => s.difference(t), "s - t"],
  intersection: [(s, t) => s.intersection(t), "s & t"],
  symmetric_difference: [(s, t) => s.symmetricDifference(t), "s ^ t"],
  subset: [(s, t) => s.isSubsetOf(t), "s.subset?(t)"],
  superset: [(s, t) => s.isSupersetOf(t), "s.superset?(t)"],
  intersect: [(s, t) => s.isIntersect(t), "s.intersect?(t)"],
  disjoint: [(s, t) => s.isDisjointFrom(t), "s.disjoint?(t)"],
  merge: [(s, t) => dup(s).merge(t, [null]), "s.dup.merge(t, [nil])"],
  subtract: [(s, t) => dup(s).subtract(t), "s.dup.subtract(t)"],
  replace: [(s, t) => dup(s).replace(t), "s.dup.replace(t)"],
  add: [(s, t) => dup(s).add([...t][0] ?? null), "s.dup.add(t.first)"],
  delete: [(s, t) => dup(s).delete([...t][0] ?? null), "s.dup.delete?(t.first) ? true : false"],
  compare_by_identity: [
    (s, t) => {
      const u = dup(s).compareByIdentity();
      return [u.isCompareByIdentity(), u.has([...t][0] ?? null)];
    },
    "u = s.dup.compare_by_identity; [u.compare_by_identity?, u.include?(t.first)]",
  ],
  include: [(s, t) => s.has([...t][0] ?? null), "s.include?(t.first)"],
};

const set = gen.set(
  gen.oneOf(gen.int({ min: 0, max: 6 }), gen.string({ charset: "alpha", maxLen: 1 })),
);

export default defineSpec({
  name: "Set methods",
  ts: (m: string, s: S, t: S) => METHODS[m][0](s, t),
  rb: "->(m, s, t) { SET_METHODS.fetch(m).call(s, t) }",
  rbSetup: `require "set"; SET_METHODS = {${Object.entries(METHODS)
    .map(([k, [, rb]]) => `${JSON.stringify(k)} => ->(s, t) { ${rb} }`)
    .join(", ")}}`,
  args: [gen.constant(...Object.keys(METHODS).map((v): Wire => ({ t: "str", v }))), set, set],
  count: 2000,
});
