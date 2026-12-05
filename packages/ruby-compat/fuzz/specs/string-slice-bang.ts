import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#slice!",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "sliceBang", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:slice!, *a), s] }",
  args: [
    gen.string({ maxLen: 8 }),
    gen.oneOf(gen.int({ min: -10, max: 10 }), gen.string({ charset: "alpha", maxLen: 2 })),
    gen.int({ min: -10, max: 10 }),
  ],
});
