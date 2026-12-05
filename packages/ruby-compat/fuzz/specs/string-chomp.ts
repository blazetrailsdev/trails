import { chomp } from "../../lib/string/chomp.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#chomp",
  ts: (s: string, t: string) => chomp(s, t),
  rb: "->(s, t) { s.chomp(t) }",
  args: [gen.string({ maxLen: 8 }), gen.string({ maxLen: 2 })],
});
