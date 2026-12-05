import { Range } from "../../lib/range.js";
import { Rational } from "../../lib/rational.js";
import { rbInspect } from "../../lib/object.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

type R = Range<unknown>;
const take = (g: Iterable<unknown>, n: number) => {
  const out: unknown[] = [];
  for (const x of g) {
    if (out.length >= n) break;
    out.push(x);
  }
  return out;
};

const METHODS: Record<string, [(r: R, v: unknown, n: number) => unknown, string]> = {
  size: [(r) => r.size(), "r.size"],
  first: [(r) => r.first(), "r.first"],
  last: [(r) => r.last(), "r.last"],
  min: [(r) => r.min(), "r.min"],
  max: [(r) => r.max(), "r.max"],
  to_s: [(r) => r.toS(), "r.to_s"],
  inspect: [(r) => rbInspect(r), "r.inspect"],
  cover: [(r, v) => r.cover(v), "r.cover?(v)"],
  include: [(r, v) => r.isInclude(v), "r.include?(v)"],
  eqq: [(r, v) => r.caseEquals(v), "r === v"],
  eq: [(r, v) => r.equals(v), "r == v"],
  each: [(r) => take(r.each(), 8), "r.each.first(8)"],
  to_a: [(r) => r.toA(), "r.to_a"],
  step: [(r, _v, n) => take(r.step(n), 8), "r.step(n).first(8)"],
};

const int = gen.int({ min: -5, max: 8, edges: false });
const num = gen.oneOf(
  int,
  int,
  gen.constant(...[-2.5, 0.5, 2.25, 7.75].map((v): Wire => ({ t: "float", v: String(v) }))),
  gen.rational({ max: 8 }),
);
const end = gen.oneOf(num, gen.nil());

export default defineSpec({
  name: "Range methods",
  ts: (m: string, b: unknown, e: unknown, x: boolean, v: unknown, n: number) =>
    METHODS[m][0](new Range(b, e, x), v, n),
  rb: "->(m, b, e, x, v, n) { RANGE_METHODS.fetch(m).call(Range.new(b, e, x), v, n) }",
  rbSetup: `RANGE_METHODS = {${Object.entries(METHODS)
    .map(([k, [, rb]]) => `${JSON.stringify(k)} => ->(r, v, n) { ${rb} }`)
    .join(", ")}}`,
  args: [
    gen.constant(...Object.keys(METHODS).map((v): Wire => ({ t: "str", v }))),
    gen.oneOf(num, num, gen.nil()),
    end,
    gen.bool(),
    gen.oneOf(int, gen.float({ edges: false })),
    gen.int({ min: 1, max: 3, edges: false }),
  ],
  count: 2000,
  permanent: [
    {
      match: ([m, b, e]: unknown[], ts, rb) =>
        ((m === "step" && !(Number.isInteger(b) && (e === null || Number.isInteger(e)))) ||
          (m === "size" && (b instanceof Rational || e instanceof Rational))) &&
        (ts.ok ? ts.inspect : ts.error_message) !== (rb.ok ? rb.inspect : rb.error_message),
      receipt: "CONVERGEABLE range-step-arithmetic-sequence",
    },
  ],
});
