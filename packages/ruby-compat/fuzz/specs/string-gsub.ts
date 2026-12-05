import { strGsub } from "../../lib/string/sub.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#gsub",
  ts: (s: string, t: string, r: string) => strGsub({ string: s }, [t, r], false),
  rb: "->(s, t, r) { s.gsub(t, r) }",
  args: [
    gen.string({ charset: "alpha", maxLen: 10 }),
    gen.string({ charset: "alpha", maxLen: 2 }),
    gen.oneOf(
      gen.string({ charset: "alpha", maxLen: 3 }),
      gen.constant(...["\\0", "\\\\", "<\\&>", "\\'"].map((v) => ({ t: "str" as const, v }))),
    ),
  ],
});
