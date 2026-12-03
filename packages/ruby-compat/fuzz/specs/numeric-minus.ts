import { numericMinus } from "../../lib/numeric.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Numeric#-",
  ts: (a: unknown, b: unknown) => numericMinus(a, b),
  rb: "->(a, b) { a - b }",
  args: [gen.oneOf(gen.int(), gen.float()), gen.oneOf(gen.int(), gen.float())],
});
