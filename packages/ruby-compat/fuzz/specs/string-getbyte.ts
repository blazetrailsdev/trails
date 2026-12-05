import { rbStrGetbyte } from "../../lib/string/byte-methods.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#getbyte",
  ts: (s: string, i: number) => rbStrGetbyte(s, i),
  rb: "->(s, i) { s.getbyte(i) }",
  args: [gen.string({ maxLen: 8 }), gen.int({ min: -20, max: 20 })],
});
