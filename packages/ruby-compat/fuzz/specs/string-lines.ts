import { rbStrLines } from "../../lib/string/each.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#lines",
  ts: (s: string, sep: string) => rbStrLines({ string: s }, sep),
  rb: "->(s, sep) { s.lines(sep) }",
  args: [
    gen.string({ maxLen: 12 }),
    gen.constant(...["\n", "", "a", "ab"].map((v) => ({ t: "str" as const, v }))),
  ],
});
