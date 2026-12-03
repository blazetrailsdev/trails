import { fixMod } from "../../lib/numeric.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Integer#%",
  ts: (a: number, b: number) => fixMod(a, b),
  rb: "->(a, b) { a % b }",
  args: [gen.int({ edges: false }), gen.int({ min: -50, max: 50, edges: false })],
});
