import { Complex, complex } from "../../lib/complex.js";
import { rbInspect } from "../../lib/object.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

const METHODS: Record<string, [(c: Complex, o: unknown) => unknown, string]> = {
  real: [(c) => c.real, "c.real"],
  imaginary: [(c) => c.imaginary, "c.imaginary"],
  imag: [(c) => c.imag, "c.imag"],
  plus: [(c, o) => c.plus(o), "c + o"],
  multiply: [
    (c, o) => (o instanceof Complex ? c.multiply(o.real) : c.multiply(o)),
    "c * (o.is_a?(Complex) ? o.real : o)",
  ],
  equals: [(c, o) => c.equals(o), "c == o"],
  to_s: [(c) => c.toS(), "c.to_s"],
  inspect: [(c) => rbInspect(c), "c.inspect"],
  coerce: [(c, o) => c.coerce(o), "c.coerce(o)"],
  kernel_complex: [(c) => complex(c.real, c.imaginary), "Complex(c.real, c.imaginary)"],
};

const part = gen.oneOf(gen.int({ min: -100, max: 100 }), gen.float(), gen.rational({ max: 20 }));

export default defineSpec({
  name: "Complex methods",
  ts: (m: string, c: Complex, o: unknown) => METHODS[m][0](c, o),
  rb: "->(m, c, o) { COMPLEX_METHODS.fetch(m).call(c, o) }",
  rbSetup: `COMPLEX_METHODS = {${Object.entries(METHODS)
    .map(([k, [, rb]]) => `${JSON.stringify(k)} => ->(c, o) { ${rb} }`)
    .join(", ")}}`,
  args: [
    gen.constant(...Object.keys(METHODS).map((v): Wire => ({ t: "str", v }))),
    gen.complex(part),
    gen.oneOf(part, gen.complex(part)),
  ],
  count: 2000,
});
