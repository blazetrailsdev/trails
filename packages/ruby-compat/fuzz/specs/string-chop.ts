import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#chop",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "chop", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:chop, *a), s] }",
  args: [
    gen.oneOf(
      gen.string(),
      gen.constant(...["a\r\n", "\r\n", "\n\r"].map((v) => ({ t: "str" as const, v }))),
    ),
  ],
});
