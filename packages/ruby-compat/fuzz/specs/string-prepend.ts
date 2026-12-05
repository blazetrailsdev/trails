import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#prepend",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "prepend", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:prepend, *a), s] }",
  args: [gen.string({ maxLen: 8 }), gen.string({ maxLen: 2 }), gen.string({ maxLen: 2 })],
});
