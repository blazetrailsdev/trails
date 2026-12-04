import { pack, unpack, unpack1 } from "../../lib/array.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

const PACK = [
  "C*",
  "n*",
  "N*",
  "v*",
  "S*",
  "l<*",
  "L>*",
  "q>*",
  "U*",
  "m",
  "m0",
  "u",
  "M",
  "H*",
  "a*",
  "A*",
  "Z*",
];
const UNPACK = ["C*", "N*", "v*", "S*", "l<*", "L>*", "q>*", "U*", "m", "m0", "u", "M", "H*", "h*"];
const OPS = [
  ...PACK.map((f) => `pack ${f}`),
  ...UNPACK.flatMap((f) => [`unpack ${f}`, `unpack1 ${f}`]),
];
const str = (v: string): Wire => ({ t: "str", v });

export default defineSpec({
  name: "Array#pack / String#unpack",
  ts: (opFmt: string, ints: number[], s: string) => {
    const [op, fmt] = opFmt.split(" ");
    if (op === "unpack") return unpack(s, fmt);
    if (op === "unpack1") return unpack1(s, fmt);
    return pack(/[mHhaAZMu]/.test(fmt) ? [s] : ints, fmt);
  },
  rb: `->(op_fmt, ints, s) {
    op, fmt = op_fmt.split(" ")
    case op
    when "unpack" then s.unpack(fmt)
    when "unpack1" then s.unpack1(fmt)
    else (/[mHhaAZMu]/.match?(fmt) ? [s] : ints).pack(fmt)
    end
  }`,
  args: [
    gen.constant(...OPS.map(str)),
    gen.array(gen.int({ min: 0, max: 300 }), 6),
    gen.oneOf(
      gen.string({ charset: "ascii", maxLen: 12 }),
      gen.string({ charset: "unicode", maxLen: 6 }),
    ),
  ],
  count: 2000,
});
