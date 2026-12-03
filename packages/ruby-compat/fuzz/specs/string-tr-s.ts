import { trTrans } from "../../lib/string/tr.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#tr_s",
  ts: (s: string, a: unknown, b: unknown) => trTrans(s, a, b, true),
  rb: "->(s, a, b) { s.tr_s(a, b) }",
  args: [
    gen.string({ charset: "alpha", maxLen: 10 }),
    gen.oneOf(
      gen.string({ charset: "alpha", maxLen: 3 }),
      gen.constant(...["a-z", "^a-c", "a-", ""].map((v) => ({ t: "str" as const, v }))),
    ),
    gen.oneOf(
      gen.string({ charset: "alpha", maxLen: 3 }),
      gen.constant(...["A-Z", "*", ""].map((v) => ({ t: "str" as const, v }))),
    ),
  ],
});
