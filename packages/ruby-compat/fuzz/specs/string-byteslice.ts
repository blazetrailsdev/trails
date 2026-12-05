import { rbStrByteslice } from "../../lib/string/byte-methods.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#byteslice",
  ts: (s: string, i: number, n: number) => rbStrByteslice(s, i, n),
  rb: "->(s, i, n) { s.byteslice(i, n) }",
  args: [
    gen.string({ charset: "ascii", maxLen: 10 }),
    gen.int({ min: -20, max: 20 }),
    gen.int({ min: -20, max: 20 }),
  ],
});
