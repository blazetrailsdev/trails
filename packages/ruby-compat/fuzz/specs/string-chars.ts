import { rbStrChars } from "../../lib/string/each.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#chars",
  ts: (s: string) => rbStrChars({ string: s }),
  rb: "->(s) { s.chars }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
