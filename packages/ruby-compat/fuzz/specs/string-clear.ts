import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#clear",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "clear", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:clear, *a), s] }",
  args: [gen.string({ maxLen: 8 })],
});
