import { rbStrInclude } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#include?",
  ts: (s: string, t: string) => rbStrInclude(s, t),
  rb: "->(s, t) { s.include?(t) }",
  args: [gen.string({ maxLen: 8 }), gen.string({ maxLen: 2 })],
});
