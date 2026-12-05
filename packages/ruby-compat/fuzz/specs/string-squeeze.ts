import { strSqueeze } from "../../lib/string/tr.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#squeeze",
  ts: (s: string, t: string) => strSqueeze(s, [t]),
  rb: "->(s, t) { s.squeeze(t) }",
  args: [
    gen.string({ charset: "alpha", maxLen: 10 }),
    gen.oneOf(
      gen.string({ charset: "alpha", maxLen: 3 }),
      gen.constant(...["a-z", "^a-c", "a-"].map((v) => ({ t: "str" as const, v }))),
    ),
  ],
});
