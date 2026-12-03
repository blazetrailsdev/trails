import { strUndump } from "../../lib/string/convert.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#undump",
  ts: (s: string) => strUndump(s),
  rb: "->(s) { s.undump }",
  args: [
    gen.oneOf(
      gen.string({ charset: "ascii" }),
      gen.constant(
        ...[
          '"abc"',
          '"\\u00E9"',
          '"\\xC3\\xA9"',
          '"\\n\\t"',
          '"\\u{1F600}"',
          '"a".force_encoding("ASCII-8BIT")',
          '"unterminated',
        ].map((v) => ({ t: "str" as const, v })),
      ),
    ),
  ],
});
