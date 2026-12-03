import { swapcase } from "../../lib/string/case-mapping.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#swapcase",
  ts: (s: string) => swapcase(s, []),
  rb: "->(s) { s.swapcase }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
