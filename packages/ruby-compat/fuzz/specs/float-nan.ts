import { isNan } from "../../lib/numeric.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Float#nan?",
  ts: (x: unknown) => isNan(x),
  rb: "->(x) { x.nan? }",
  args: [gen.float()],
});
