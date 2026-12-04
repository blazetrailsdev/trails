import { numericPow } from "../../lib/numeric.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Numeric#**",
  ts: (a: unknown, b: unknown) => numericPow(a, b),
  rb: "->(a, b) { a ** b }",
  args: [
    gen.oneOf(gen.int({ min: -50, max: 50 }), gen.float()),
    gen.oneOf(gen.int({ min: -4, max: 12 }), gen.float()),
  ],
  permanent: [
    {
      match: (a: unknown, b: unknown) =>
        typeof a === "number" && a < 0 && typeof b === "number" && !Number.isInteger(b),
      receipt: "CONVERGEABLE numeric-pow-complex-libm-ulp",
    },
  ],
});
