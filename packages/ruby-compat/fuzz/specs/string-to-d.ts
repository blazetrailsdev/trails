import { toD } from "../../lib/big-decimal.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#to_d",
  ts: (s: string) => toD(s),
  rb: "->(s) { s.to_d }",
  rbSetup: 'require "bigdecimal/util"',
  args: [
    gen.oneOf(
      gen.string({ charset: "digits", maxLen: 8 }),
      gen.string({ maxLen: 8 }),
      gen.constant(
        { t: "str", v: "0x1F" },
        { t: "str", v: "-0b101" },
        { t: "str", v: "0o17" },
        { t: "str", v: "1_000.5e3" },
        { t: "str", v: " 12abc" },
      ),
    ),
  ],
});
