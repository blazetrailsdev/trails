import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#reverse",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "reverse", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:reverse, *a), s] }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
