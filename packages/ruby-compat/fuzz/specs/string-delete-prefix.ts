import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#delete_prefix",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "deletePrefix", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:delete_prefix, *a), s] }",
  args: [gen.string({ maxLen: 8 }), gen.string({ maxLen: 2 })],
});
