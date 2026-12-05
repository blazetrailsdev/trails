import { rbStrByterindexM } from "../../lib/string/byte-methods.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#byterindex",
  ts: (s: string, t: string) => rbStrByterindexM(s, t),
  rb: "->(s, t) { s.byterindex(t) }",
  args: [gen.string({ maxLen: 10 }), gen.string({ maxLen: 2 })],
});
