import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#bytesplice",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "bytesplice", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:bytesplice, *a), s] }",
  args: [
    gen.string({ charset: "ascii", maxLen: 8 }),
    gen.int({ min: -10, max: 10 }),
    gen.int({ min: -10, max: 10 }),
    gen.string({ maxLen: 2 }),
  ],
});
