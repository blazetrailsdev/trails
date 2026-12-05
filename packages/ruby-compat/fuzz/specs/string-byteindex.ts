import { rbStrByteindexM } from "../../lib/string/byte-methods.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#byteindex",
  ts: (s: string, t: string) => rbStrByteindexM(s, t),
  rb: "->(s, t) { s.byteindex(t) }",
  args: [gen.string({ maxLen: 10 }), gen.string({ maxLen: 2 })],
});
