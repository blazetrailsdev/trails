import { toI } from "../../lib/numeric.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "#to_i",
  ts: (x: unknown) => toI(x),
  rb: "->(x) { x.to_i }",
  args: [
    gen.oneOf(
      gen.nil(),
      gen.oneOf(gen.int(), gen.float()),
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
    ),
  ],
});
