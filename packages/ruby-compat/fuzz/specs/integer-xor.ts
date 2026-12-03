import { intXor } from "../../lib/numeric.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Integer#^",
  ts: (a: unknown, b: unknown) => intXor(a, b),
  rb: "->(a, b) { a ^ b }",
  args: [gen.int(), gen.int()],
});
