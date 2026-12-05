import { rbStrSum } from "../../lib/string/byte-methods.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#sum",
  ts: (s: string, n: number) => rbStrSum(s, n),
  rb: "->(s, n) { s.sum(n) }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" })), gen.int({ min: 0, max: 70 })],
});
