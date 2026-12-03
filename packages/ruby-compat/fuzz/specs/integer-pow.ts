import { numericPow } from "../../lib/numeric.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Integer#**",
  ts: (a: unknown, b: unknown) => numericPow(a, b),
  rb: "->(a, b) { a ** b }",
  args: [
    gen.oneOf(gen.int({ min: -40, max: 40 }), gen.int()),
    gen.oneOf(
      gen.int({ min: -70, max: 70 }),
      gen.int({ min: 100, max: 10_000, edges: false }),
      gen.constant(
        ...["2147483647", "4611686018427387904", "-4611686018427387905", "100000000000"].map(
          (v) => ({ t: "int" as const, v }),
        ),
      ),
    ),
  ],
});
