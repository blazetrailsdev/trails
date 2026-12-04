import { Shellwords } from "../../lib/shellwords.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

const SHELL_EDGES = [
  "a b c",
  "a 'b c' d",
  'a "b c" d',
  'a "b\\"c" d',
  "a\\ b c",
  "'unterminated",
  '"unterminated',
  "a\\",
  "  leading and trailing  ",
  "a'b'c\"d\"e",
  "'' \"\"",
  "a\\\nb",
  '"\\$x \\` \\\\ \\a"',
  "x\ty\nz",
];

export default defineSpec({
  name: "Shellwords.split",
  ts: (s: string) => Shellwords.shellwords(s),
  rb: "->(s) { Shellwords.split(s) }",
  rbSetup: 'require "shellwords"',
  args: [
    gen.oneOf(
      gen.constant(...SHELL_EDGES.map((v) => ({ t: "str" as const, v }))),
      gen.string({ charset: "ascii", maxLen: 12 }),
      gen.string({ maxLen: 8 }),
    ),
  ],
});
