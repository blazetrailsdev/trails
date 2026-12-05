import { Rational } from "../../lib/rational.js";
import { rbInspect } from "../../lib/object.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

type N = number | bigint | Rational;

const METHODS: Record<string, [(r: Rational, o: N) => unknown, string]> = {
  cmp: [(r, o) => r.cmp(o), "r <=> o"],
  add: [(r, o) => r.add(o), "r + o"],
  equals: [(r, o) => r.equals(o), "r == o"],
  coerce: [(r, o) => r.coerce(o), "r.coerce(o)"],
  mul: [(r, o) => r.mul(o), "r * o"],
  quo: [(r, o) => r.quo(o), "r / o"],
  div: [(r, o) => r.div(o), "r.div(o)"],
  mod: [(r, o) => r.mod(o), "r % o"],
  zero: [(r) => r.isZero(), "r.zero?"],
  to_i: [(r) => r.toI(), "r.to_i"],
  round: [(r) => r.round(), "r.round"],
  to_f: [(r) => r.toF(), "r.to_f"],
  to_s: [(r) => r.toString(), "r.to_s"],
  inspect: [(r) => rbInspect(r), "r.inspect"],
};

export default defineSpec({
  name: "Rational methods",
  ts: (m: string, r: Rational, o: N) => METHODS[m][0](r, o),
  rb: "->(m, r, o) { RATIONAL_METHODS.fetch(m).call(r, o) }",
  rbSetup: `RATIONAL_METHODS = {${Object.entries(METHODS)
    .map(([k, [, rb]]) => `${JSON.stringify(k)} => ->(r, o) { ${rb} }`)
    .join(", ")}}`,
  args: [
    gen.constant(...Object.keys(METHODS).map((v): Wire => ({ t: "str", v }))),
    gen.rational(),
    gen.oneOf(gen.int({ min: -50, max: 50 }), gen.rational({ max: 50 })),
  ],
  count: 2000,
});
