import { regexpEscape } from "../../lib/regexp.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Regexp.escape",
  ts: (s: string) => regexpEscape(s),
  rb: "->(s) { Regexp.escape(s) }",
  args: [
    gen.oneOf(
      gen.oneOf(gen.string(), gen.string({ charset: "any" })),
      gen.string({ charset: "ascii" }),
    ),
  ],
  permanent: [
    {
      match: (_args, ts, rb) =>
        ts.ok && rb.ok && ts.inspect === rb.inspect.replace(/\\\\([ #-])/g, "$1"),
      receipt: "CONVERGEABLE regexp-escape-escapes-dash-hash-space",
    },
  ],
});
