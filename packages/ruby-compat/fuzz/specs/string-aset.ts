import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#[]=",
  ts: (s: string, ...a: unknown[]) => rbStrSend(s, "set", ...a),
  rb: "->(s, *a) { s = s.dup; [s.public_send(:[]=, *a), s] }",
  args: [
    gen.string({ maxLen: 6 }),
    gen.oneOf(gen.int({ min: -10, max: 10 }), gen.string({ charset: "alpha", maxLen: 2 })),
    gen.int({ min: -1, max: 4 }),
    gen.string({ maxLen: 2 }),
  ],
});
