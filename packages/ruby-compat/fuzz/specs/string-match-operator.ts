import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#=~",
  ts: (s: string, t: string, re: boolean) =>
    rbStrSend(s, "matchOperator", re ? new RegExp(t) : t)[0],
  rb: "->(s, t, re) { s =~ (re ? Regexp.new(t) : t) }",
  args: [
    gen.string({ charset: "alpha", maxLen: 8 }),
    gen.string({ charset: "alpha", maxLen: 2 }),
    gen.constant({ t: "bool", v: true }, { t: "bool", v: false }),
  ],
});
