import { stringSplit } from "../../lib/string/split.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#split",
  ts: (s: string, t: string | null, n: number, re: boolean) =>
    stringSplit(s, re && t != null ? new RegExp(t) : t, n),
  rb: "->(s, t, n, re) { s.split(re && t ? Regexp.new(t) : t, n) }",
  args: [
    gen.string({ charset: "unicode", maxLen: 12 }),
    gen.constant(
      { t: "nil" },
      ...[" ", ",", "a", "", "ab", "a|(b)"].map((v) => ({ t: "str" as const, v })),
    ),
    gen.int({ min: -2, max: 4 }),
    gen.constant({ t: "bool", v: true }, { t: "bool", v: false }),
  ],
});
