import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#setbyte",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "setbyte", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:setbyte, *a), s] }",
  args: [
    gen.string({ charset: "ascii", maxLen: 8 }),
    gen.int({ min: -10, max: 10 }),
    gen.int({ min: 0, max: 255 }),
  ],
});
