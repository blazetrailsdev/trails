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
  "Z3",
  "a5",
  "c*",
  "s*",
  "s>*",
  "V*",
  "i*",
  "I<*",
  "j*",
  "J>*",
  "w*",
  "f*",
  "F*",
  "e*",
  "E*",
  "d*",
  "D*",
  "g*",
  "G*",
  "b*",
  "B*",
  "b5",
  "B12",
  "h*",
  "h3",
];
const UNPACK = [
  ...["C*", "N*", "v*", "S*", "l<*", "L>*", "q>*", "U*", "m", "m0", "u", "M", "H*", "h*"],
  ...["c*", "s*", "s>*", "n*", "V*", "i*", "I*", "j<*", "J*", "w*", "a*", "a3", "A*", "A4"],
  ...["Z*", "Z2", "b*", "B*", "b5", "B9", "f*", "F*", "e*", "E*", "d*", "D*", "g*", "G*"],
];
const OPS = [
  ...PACK.map((f) => `pack ${f}`),
  ...UNPACK.flatMap((f) => [`unpack ${f}`, `unpack1 ${f}`]),
];
const str = (v: string): Wire => ({ t: "str", v });

export default defineSpec({
  name: "Array#pack / String#unpack",
  ts: (opFmt: string, ints: number[], s: string) => {
    const [op, fmt] = opFmt.split(" ");
    const float = (v: unknown) => (v != null && /[fFeEdDgG]/.test(fmt) ? new Number(v) : v);
    if (op === "unpack") return unpack(s, fmt).map(float);
    if (op === "unpack1") return float(unpack1(s, fmt));
    return pack(/[mHhaAZMubB]/.test(fmt) ? [s] : ints, fmt);
  },
  rb: `->(op_fmt, ints, s) {
    op, fmt = op_fmt.split(" ")
    case op
    when "unpack" then s.unpack(fmt)
    when "unpack1" then s.unpack1(fmt)
    else (/[mHhaAZMubB]/.match?(fmt) ? [s] : ints).pack(fmt)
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
