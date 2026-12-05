import { BigDecimal } from "../../lib/big-decimal.js";
import { rbInspect } from "../../lib/object.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

const METHODS: Record<string, [(d: BigDecimal, o: BigDecimal, n: number) => unknown, string]> = {
  nan: [(d) => d.isNan(), "d.nan?"],
  finite: [(d) => d.isFinite(), "d.finite?"],
  infinite: [(d) => d.isInfinite(), "d.infinite?"],
  to_s: [(d) => d.toString(), "d.to_s"],
  to_s_f: [(d) => d.toString("F"), "d.to_s('F')"],
  inspect: [(d) => rbInspect(d), "d.inspect"],
  to_i: [(d) => d.toI(), "d.to_i"],
  to_f: [(d) => d.toF(), "d.to_f"],
  zero: [(d) => d.isZero(), "d.zero?"],
  negative: [(d) => d.isNegative(), "d.negative?"],
  abs: [(d) => d.abs(), "d.abs"],
  mult: [(d, o) => d.mult(o), "d * o"],
  cmp: [(d, o) => d.compareTo(o), "d <=> o"],
  eq: [(d, o) => d.equals(o), "d == o"],
  round: [(d, _o, n) => d.round(n), "d.round(n)"],
  round0: [(d) => d.round(), "d.round"],
  round_half_even: [(d, _o, n) => d.round(n, ":half_even"), "d.round(n, :half_even)"],
  round_down: [(d, _o, n) => d.round(n, ":down"), "d.round(n, :down)"],
  exponent: [(d) => d.exponent(), "d.exponent"],
  sign: [(d) => d.sign(), "d.sign"],
};

export default defineSpec({
  name: "BigDecimal methods",
  ts: (m: string, d: BigDecimal, o: BigDecimal, n: number) => METHODS[m][0](d, o, n),
  rb: "->(m, d, o, n) { BIG_DECIMAL_METHODS.fetch(m).call(d, o, n) }",
  rbSetup: `require "bigdecimal"; BIG_DECIMAL_METHODS = {${Object.entries(METHODS)
    .map(([k, [, rb]]) => `${JSON.stringify(k)} => ->(d, o, n) { ${rb} }`)
    .join(", ")}}`,
  args: [
    gen.constant(...Object.keys(METHODS).map((v): Wire => ({ t: "str", v }))),
    gen.bigDecimal(),
    gen.bigDecimal(),
    gen.int({ min: -3, max: 5, edges: false }),
  ],
  count: 2000,
});
