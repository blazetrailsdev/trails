import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#rindex",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "rindex", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:rindex, *a), s] }",
  args: [gen.string({ maxLen: 8 }), gen.string({ maxLen: 2 }), gen.int({ min: -10, max: 10 })],
});
