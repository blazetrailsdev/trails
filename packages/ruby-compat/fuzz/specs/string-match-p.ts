import { rbStrMatchMP } from "../../lib/string/sub.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#match?",
  ts: (s: string, t: string, pos: number, re: boolean) =>
    rbStrMatchMP({ string: s }, re ? new RegExp(t) : t, pos),
  rb: "->(s, t, pos, re) { s.match?(re ? Regexp.new(t) : t, pos) }",
  args: [
    gen.string({ charset: "alpha", maxLen: 8 }),
    gen.string({ charset: "alpha", maxLen: 2 }),
    gen.int({ min: -10, max: 10 }),
    gen.constant({ t: "bool", v: true }, { t: "bool", v: false }),
  ],
});
