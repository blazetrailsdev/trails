import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#lstrip",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "lstrip", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:lstrip, *a), s] }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
