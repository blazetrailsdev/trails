import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#replace",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "replace", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:replace, *a), s] }",
  args: [gen.string({ maxLen: 8 }), gen.string({ maxLen: 8 })],
});
