import { isFinite } from "../../lib/numeric.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Float#finite?",
  ts: (x: unknown) => isFinite(x),
  rb: "->(x) { x.finite? }",
  args: [gen.oneOf(gen.int(), gen.float())],
});
