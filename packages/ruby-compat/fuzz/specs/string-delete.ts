import { strDelete } from "../../lib/string/tr.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#delete",
  ts: (s: string, t: string) => strDelete(s, [t]),
  rb: "->(s, t) { s.delete(t) }",
  args: [
    gen.string({ charset: "alpha", maxLen: 10 }),
    gen.oneOf(
      gen.string({ charset: "alpha", maxLen: 3 }),
      gen.constant(...["a-z", "^a-c", "a-", "\\-"].map((v) => ({ t: "str" as const, v }))),
    ),
  ],
});
