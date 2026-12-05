import { pack, unpack, unpack1 } from "../../lib/array.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

const PACK = [
  "C*",
  "c*",
  "n*",
  "N*",
  "v*",
  "V*",
  "s*",
  "S*",
  "i*",
  "I*",
  "l<*",
  "L>*",
  "q>*",
  "j*",
  "J>*",
  "w*",
  "U*",
  "d*",
  "D*",
  "f*",
  "F*",
  "e*",
  "E*",
  "g*",
  "G*",
  "p",
  "P",
  "m",
  "m0",
  "u",
  "M",
  "H*",
  "h*",
  "B*",
  "b*",
  "B5",
  "b13",
  "a*",
  "A*",
  "Z*",
];
const UNPACK = [
  "C*",
  "c*",
  "n*",
  "N*",
  "v*",
  "V*",
  "s*",
  "S*",
  "S3",
  "i*",
  "I*",
  "l<*",
  "L>*",
  "q>*",
  "j*",
  "J>*",
  "w*",
  "U*",
  "d*",
  "D*",
  "f*",
  "F*",
  "e*",
  "E*",
  "g*",
  "G*",
  "e2",
  "p*",
  "P",
  "m",
  "m0",
  "u",
  "M",
  "H*",
  "h*",
  "B*",
  "b*",
  "B5",
  "a*",
  "a3",
  "A*",
  "A4",
  "Z*",
  "Z3",
  "x2a*",
  "a3X2a*",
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
    if (op === "unpack") return unpack(s, fmt);
    if (op === "unpack1") return unpack1(s, fmt);
    return pack(/[mHhBbaAZMu]/.test(fmt) ? [s] : ints, fmt);
  },
  rb: `->(op_fmt, ints, s) {
    op, fmt = op_fmt.split(" ")
    case op
    when "unpack" then s.unpack(fmt)
    when "unpack1" then s.unpack1(fmt)
    else (/[mHhBbaAZMu]/.match?(fmt) ? [s] : ints).pack(fmt)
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
