import {
  aryCount,
  aryDelete,
  aryDeleteIf,
  aryIncludes,
  aryJoin,
  arySlice,
  compact,
  compactBang,
  deleteAt,
  each,
  first,
  flatten,
  isIntersect,
  last,
  product,
  rbAryBsearch,
  rbAryBsearchIndex,
  rbAryFetch,
  rbAryFirst,
  rbAryInitialize,
  rbAryReplace,
  rbCheckArrayType,
  sort,
  sortByBang,
  take,
  toA,
  toH,
  union,
  uniq,
  uniqBang,
} from "../../lib/array.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

type A = unknown[];
const ints = (a: A) => a.filter((x): x is number => typeof x === "number").sort((x, y) => x - y);

const METHODS: Record<string, [(a: A, b: A, n: number) => unknown, string]> = {
  first: [(a) => first(a), "a.first"],
  first_n: [(a, _b, n) => rbAryFirst(a, n), "a.first(n)"],
  last: [(a) => last(a), "a.last"],
  last_n: [(a, _b, n) => last(a, n), "a.last(n)"],
  take: [(a, _b, n) => take(a, n), "a.take(n)"],
  fetch: [(a, _b, n) => rbAryFetch(a, n), "a.fetch(n)"],
  aref: [(a, _b, n) => arySlice(a, n), "a[n]"],
  aref_len: [(a, b, n) => arySlice(a, n, b.length), "a[n, b.length]"],
  compact: [(a) => compact(a), "a.compact"],
  compact_bang: [(a) => compactBang([...a]), "a.dup.compact!"],
  flatten: [(a, b) => flatten([a, [b, [a]]]), "[a, [b, [a]]].flatten"],
  uniq: [(a) => uniq(a), "a.uniq"],
  uniq_bang: [(a) => uniqBang([...a]), "a.dup.uniq!"],
  include: [(a, b) => aryIncludes(a, b[0] ?? null), "a.include?(b[0])"],
  union: [(a, b) => union(a, b), "a.union(b)"],
  product: [(a, b) => product(a, b), "a.product(b)"],
  intersect: [(a, b) => isIntersect(a, b), "a.intersect?(b)"],
  sort: [(a) => sort(ints(a)), "a.grep(Integer).sort"],
  join: [(a, b) => aryJoin(a, String(b.length)), "a.join(b.length.to_s)"],
  delete_at: [(a, _b, n) => deleteAt([...a], n), "a.dup.delete_at(n)"],
  delete: [(a, b) => aryDelete([...a], b[0] ?? null), "a.dup.delete(b[0])"],
  delete_if: [(a) => aryDeleteIf([...a], (x) => x == null), "a.dup.delete_if(&:nil?)"],
  new: [(a, b) => rbAryInitialize(a.length, b[0] ?? null), "Array.new(a.length, b[0])"],
  count: [(a) => aryCount(a), "a.count"],
  count_block: [(a) => aryCount(a, (x) => x == null), "a.count(&:nil?)"],
  each: [
    (a) => {
      const r: unknown[] = [];
      each(a, (x) => r.unshift(x));
      return r;
    },
    "r = []; a.each { |x| r.unshift(x) }; r",
  ],
  to_a: [(a) => toA(a), "a.to_a"],
  to_h: [
    (a, b) => toH(a.map((x, i) => [x, b[i] ?? null])),
    "a.each_with_index.map { |x, i| [x, b[i]] }.to_h",
  ],
  try_convert: [(a) => rbCheckArrayType(a), "Array.try_convert(a)"],
  sort_by_bang: [(a) => sortByBang(ints(a), (x) => -x), "a.grep(Integer).sort.sort_by! { |x| -x }"],
  replace: [(a, b) => rbAryReplace([...a], b), "a.dup.replace(b)"],
  bsearch: [
    (a, _b, n) => rbAryBsearch(ints(a), (x) => x >= n),
    "a.grep(Integer).sort.bsearch { |x| x >= n }",
  ],
  bsearch_index: [
    (a, _b, n) => rbAryBsearchIndex(ints(a), (x) => x >= n),
    "a.grep(Integer).sort.bsearch_index { |x| x >= n }",
  ],
};

const elem = gen.oneOf(
  gen.nil(),
  gen.int({ min: -5, max: 5 }),
  gen.string({ charset: "alpha", maxLen: 2 }),
);

export default defineSpec({
  name: "Array methods",
  ts: (m: string, a: A, b: A, n: number) => METHODS[m][0](a, b, n),
  rb: "->(m, a, b, n) { ARRAY_METHODS.fetch(m).call(a, b, n) }",
  rbSetup: `ARRAY_METHODS = {${Object.entries(METHODS)
    .map(([k, [, rb]]) => `${JSON.stringify(k)} => ->(a, b, n) { ${rb} }`)
    .join(", ")}}`,
  args: [
    gen.constant(...Object.keys(METHODS).map((v): Wire => ({ t: "str", v }))),
    gen.array(elem),
    gen.array(elem),
    gen.int({ min: -6, max: 6 }),
  ],
  count: 2000,
});
