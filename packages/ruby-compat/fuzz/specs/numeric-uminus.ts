import { numericUminus } from "../../lib/numeric.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Numeric#-@",
  ts: (x: unknown) => numericUminus(x),
  rb: "->(x) { -x }",
  args: [gen.oneOf(gen.int(), gen.float())],
});
