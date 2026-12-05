import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#center",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "center", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:center, *a), s] }",
  args: [
    gen.string({ maxLen: 8 }),
    gen.int({ min: 0, max: 12 }),
    gen.oneOf(gen.string({ charset: "alpha", maxLen: 2 }), gen.string({ maxLen: 2 })),
  ],
});
