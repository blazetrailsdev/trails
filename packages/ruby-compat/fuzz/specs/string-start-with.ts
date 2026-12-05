import { rbStrStartWith } from "../../lib/string/sub.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#start_with?",
  ts: (s: string, t: string) => rbStrStartWith(s, t),
  rb: "->(s, t) { s.start_with?(t) }",
  args: [gen.string({ maxLen: 6 }), gen.string({ maxLen: 2 })],
});
