import { rbStrStartWith } from "../../lib/string/sub.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#start_with?",
  ts: (s: string, t: string, re: boolean) => rbStrStartWith(s, re ? new RegExp(t) : t),
  rb: "->(s, t, re) { s.start_with?(re ? Regexp.new(t) : t) }",
  args: [
    gen.string({ charset: "alpha", maxLen: 6 }),
    gen.string({ charset: "alpha", maxLen: 2 }),
    gen.constant({ t: "bool", v: true }, { t: "bool", v: false }),
  ],
});
