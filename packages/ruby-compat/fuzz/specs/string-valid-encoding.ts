import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#valid_encoding?",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "isValidEncoding", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:valid_encoding?, *a), s] }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
