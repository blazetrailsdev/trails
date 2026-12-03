import { codepoints } from "../../lib/string/each.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#codepoints",
  ts: (s: string) => codepoints(s),
  rb: "->(s) { s.codepoints }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
