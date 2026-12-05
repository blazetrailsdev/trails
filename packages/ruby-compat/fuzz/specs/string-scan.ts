import { rbStrScan } from "../../lib/string/sub.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#scan",
  ts: (s: string, t: string) => rbStrScan({ string: s }, t),
  rb: "->(s, t) { s.scan(t) }",
  args: [gen.string({ charset: "alpha", maxLen: 12 }), gen.string({ charset: "alpha", maxLen: 2 })],
});
