import { trTrans } from "../../lib/string/tr.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#tr",
  ts: (s: string, a: unknown, b: unknown) => trTrans(s, a, b, false),
  rb: "->(s, a, b) { s.tr(a, b) }",
  args: [
    gen.string({ charset: "alpha", maxLen: 10 }),
    gen.oneOf(
      gen.string({ charset: "alpha", maxLen: 3 }),
      gen.constant(
        ...["a-z", "^a-c", "a-", "\\-", "^", "c-a", ""].map((v) => ({ t: "str" as const, v })),
      ),
    ),
    gen.oneOf(
      gen.string({ charset: "alpha", maxLen: 3 }),
      gen.constant(...["A-Z", "*", "x-y", ""].map((v) => ({ t: "str" as const, v }))),
    ),
  ],
});
