import { stringSplit } from "../../lib/string/split.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#split",
  ts: (s: string, t: string, n: number) => stringSplit(s, t, n),
  rb: "->(s, t, n) { s.split(t, n) }",
  args: [
    gen.string({ charset: "unicode", maxLen: 12 }),
    gen.constant(...[" ", ",", "a", "", "ab"].map((v) => ({ t: "str" as const, v }))),
    gen.int({ min: -2, max: 4 }),
  ],
});
