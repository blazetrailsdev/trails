import { rbDbl2num } from "../../lib/numeric.js";
import { rbStrToF } from "../../lib/string/convert.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#to_f",
  ts: (s: string) => rbDbl2num(rbStrToF(s)),
  rb: "->(s) { s.to_f }",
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
