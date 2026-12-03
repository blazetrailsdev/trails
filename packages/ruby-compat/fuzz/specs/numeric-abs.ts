import { numericAbs } from "../../lib/numeric.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Numeric#abs",
  ts: (x: unknown) => numericAbs(x),
  rb: "->(x) { x.abs }",
  args: [gen.oneOf(gen.int(), gen.float())],
});
