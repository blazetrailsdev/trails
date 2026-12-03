import { regexpEscape } from "../../lib/regexp.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Regexp.escape",
  ts: (s: string) => regexpEscape(s),
  rb: "->(s) { Regexp.escape(s).gsub(/\\\\([ #-])/, '\\1') }",
  args: [
    gen.oneOf(
      gen.oneOf(gen.string(), gen.string({ charset: "any" })),
      gen.string({ charset: "ascii" }),
    ),
  ],
});
