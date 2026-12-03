import { succ } from "../../lib/string/succ.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#succ",
  ts: (s: string) => succ(s),
  rb: "->(s) { s.succ }",
  args: [
    gen.oneOf(
      gen.oneOf(gen.string(), gen.string({ charset: "any" })),
      gen.string({ charset: "ascii", maxLen: 4 }),
      gen.constant(
        ...["az", "zz", "Zz", "a9", "Az-9", "1.9", "-9", "***", "\u00FF"].map((v) => ({
          t: "str" as const,
          v,
        })),
      ),
    ),
  ],
});
