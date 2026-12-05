import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#=~",
  ts: (s: string, t: string) => rbStrSend(s, "matchOperator", new RegExp(t))[0],
  rb: "->(s, t) { s =~ Regexp.new(t) }",
  args: [gen.string({ charset: "alpha", maxLen: 8 }), gen.string({ charset: "alpha", maxLen: 2 })],
});
