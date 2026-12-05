import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#*",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "multiply", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:*, *a), s] }",
  args: [gen.string({ maxLen: 4 }), gen.int({ min: -1, max: 5 })],
});
