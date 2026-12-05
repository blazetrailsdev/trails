import { rbStrToI } from "../../lib/string/convert.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#to_i",
  ts: (s: string, base: number) => rbStrToI(s, base),
  rb: "->(s, base) { s.to_i(base) }",
  args: [
    gen.oneOf(
      gen.string({ charset: "digits", maxLen: 12 }),
      gen.string({ charset: "ascii", maxLen: 8 }),
      gen.string({ charset: "unicode", maxLen: 8 }),
    ),
    gen.constant(...[2, 8, 10, 16, 36].map((v) => ({ t: "int" as const, v: String(v) }))),
  ],
});
