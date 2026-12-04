import { Shellwords } from "../../lib/shellwords.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Shellwords.escape",
  ts: (s: string) => Shellwords.escape(s),
  rb: "->(s) { Shellwords.escape(s) }",
  rbSetup: 'require "shellwords"',
  args: [gen.oneOf(gen.string({ charset: "ascii", maxLen: 12 }), gen.string({ charset: "any" }))],
});
