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
      match: (_args, ts, rb) => {
        const parts = (o: typeof ts) =>
          o.ok
            ? (/^\((.+?)((?<!e)[+-][^+-]*(?:e[+-]\d+)?)i\)$/
                .exec(o.inspect)
                ?.slice(1)
                .map(Number) ?? null)
            : null;
        const t = parts(ts);
        const r = parts(rb);
        return (
          t !== null &&
          r !== null &&
          t.every((x, i) => Math.abs(x - r[i]) <= Math.abs(r[i]) * 4 * Number.EPSILON)
        );
      },
      receipt: "CONVERGEABLE numeric-pow-complex-libm-ulp",
    },
  ],
});
