import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#ascii_only?",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "isAsciiOnly", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:ascii_only?, *a), s] }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
