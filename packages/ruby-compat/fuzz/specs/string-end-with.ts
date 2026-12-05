import { rbStrEndWith } from "../../lib/string/sub.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#end_with?",
  ts: (s: string, t: string) => rbStrEndWith(s, t),
  rb: "->(s, t) { s.end_with?(t) }",
  args: [gen.string({ maxLen: 6 }), gen.string({ maxLen: 2 })],
});
