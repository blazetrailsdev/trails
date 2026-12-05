import {
  count,
  drop,
  eachCons,
  eachSlice,
  eachWithIndex,
  eachWithObject,
  filterMap,
  find,
  first,
  grep,
  groupBy,
  isAll,
  isAny,
  isInclude,
  isNone,
  isOne,
  map,
  maxBy,
  minBy,
  partition,
  reduce,
  reject,
  sortBy,
  sum,
  take,
  takeWhile,
  tally,
} from "../../lib/enumerable.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

type A = (number | null)[];
const odd = (x: number | null) => x != null && x % 2 !== 0;
const neg = (x: number | null) => (x == null ? 0 : 0 - x);

const METHODS: Record<string, [(a: A, n: number) => unknown, string]> = {
  partition: [(a) => partition(a, odd), "a.partition { |x| x&.odd? }"],
  group_by: [(a) => groupBy(a, odd), "a.group_by { |x| x&.odd? || false }"],
  tally: [(a) => tally(a), "a.tally"],
  grep: [(a) => grep(a, Number), "a.grep(Integer)"],
  reject: [(a) => reject(a, odd), "a.reject { |x| x&.odd? }"],
  count: [(a, n) => count(a, n), "a.count(n)"],
  count_block: [(a) => count(a, odd), "a.count { |x| x&.odd? }"],
  filter_map: [
    (a) => filterMap(a, (x) => odd(x) && x! * 2),
    "a.filter_map { |x| x&.odd? && x * 2 }",
  ],
  find: [(a) => find(a, odd), "a.find { |x| x&.odd? }"],
  map: [(a) => map(a, neg), "a.map { |x| x.nil? ? 0 : -x }"],
  first: [(a) => first(a), "a.each.first"],
  first_n: [(a, n) => first(a, Math.abs(n)), "a.each.first(n.abs)"],
  take: [(a, n) => take(a, Math.abs(n)), "a.each.take(n.abs)"],
  take_while: [(a) => takeWhile(a, odd), "a.take_while { |x| x&.odd? }"],
  drop: [(a, n) => drop(a, Math.abs(n)), "a.each.drop(n.abs)"],
  each_with_index: [
    (a) => {
      const r: unknown[] = [];
      eachWithIndex(a, (x, i) => r.push([x, i]));
      return r;
    },
    "r = []; a.each_with_index { |x, i| r << [x, i] }; r",
  ],
  each_with_object: [
    (a) => eachWithObject(a, [] as unknown[], (x, m) => m.unshift(x)),
    "a.each_with_object([]) { |x, m| m.unshift(x) }",
  ],
  sort_by: [(a) => sortBy(a, neg), "a.sort_by { |x| x.nil? ? 0 : -x }"],
  each_slice: [(a, n) => toArr(eachSlice(a, Math.abs(n) + 1)), "a.each_slice(n.abs + 1).to_a"],
  each_cons: [(a, n) => toArr(eachCons(a, Math.abs(n) + 1)), "a.each_cons(n.abs + 1).to_a"],
  min_by: [(a) => minBy(a, neg), "a.min_by { |x| x.nil? ? 0 : -x }"],
  max_by: [(a) => maxBy(a, neg), "a.max_by { |x| x.nil? ? 0 : -x }"],
  all: [(a) => isAll(a), "a.all?"],
  all_block: [(a) => isAll(a, odd), "a.all? { |x| x&.odd? }"],
  any: [(a) => isAny(a), "a.any?"],
  one: [(a, n) => isOne(a, n), "a.one?(n)"],
  none: [(a) => isNone(a, odd), "a.none? { |x| x&.odd? }"],
  include: [(a, n) => isInclude(a, n), "a.each.include?(n)"],
  sum: [(a) => sum(a.filter((x) => x != null)), "a.compact.sum"],
  sum_init: [
    (a, n) =>
      sum(
        a.filter((x) => x != null),
        n,
        neg,
      ),
    "a.compact.sum(n) { |x| -x }",
  ],
  reduce_op: [
    (a) =>
      reduce(
        a.filter((x) => x != null),
        "+",
      ),
    "a.compact.reduce(:+)",
  ],
  reduce_init: [
    (a, n) =>
      reduce(
        a.filter((x) => x != null),
        n,
        (m: number, x: number) => m * 2 - x,
      ),
    "a.compact.reduce(n) { |m, x| m * 2 - x }",
  ],
};

function toArr(e: Iterable<unknown>): unknown[] {
  return [...e];
}

export default defineSpec({
  name: "Enumerable methods",
  ts: (m: string, a: A, n: number) => METHODS[m][0](a, n),
  rb: "->(m, a, n) { ENUMERABLE_METHODS.fetch(m).call(a, n) }",
  rbSetup: `ENUMERABLE_METHODS = {${Object.entries(METHODS)
    .map(([k, [, rb]]) => `${JSON.stringify(k)} => ->(a, n) { ${rb} }`)
    .join(", ")}}`,
  args: [
    gen.constant(...Object.keys(METHODS).map((v): Wire => ({ t: "str", v }))),
    gen.array(gen.oneOf(gen.nil(), gen.int({ min: -9, max: 9 })), 7),
    gen.int({ min: -4, max: 4 }),
  ],
  count: 2000,
});
