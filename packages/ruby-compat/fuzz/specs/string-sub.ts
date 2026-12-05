import { rbStrSub } from "../../lib/string/sub.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#sub",
  ts: (s: string, t: string, r: string) => rbStrSub({ string: s }, t, r),
  rb: "->(s, t, r) { s.sub(t, r) }",
  args: [
    gen.string({ charset: "alpha", maxLen: 10 }),
    gen.string({ charset: "alpha", maxLen: 3 }),
    gen.oneOf(
      gen.string({ charset: "alpha", maxLen: 3 }),
      gen.constant(...["\\0", "\\\\", "<\\&>", "\\`"].map((v) => ({ t: "str" as const, v }))),
    ),
  ],
});
