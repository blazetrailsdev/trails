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
      match: (s: string) => /[ #-]/.test(s),
      receipt:
        'PERMANENT RFC 0274 "Permanent gaps" (2026-12-03): MRI escapes -, # and space, which a u-flagged JS pattern rejects',
    },
  ],
});
