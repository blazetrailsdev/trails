import { rbStrRpartition } from "../../lib/string/sub.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#rpartition",
  ts: (s: string, t: unknown) => rbStrRpartition(s, t),
  rb: "->(s, t) { s.rpartition(t) }",
  args: [gen.string({ charset: "alpha", maxLen: 8 }), gen.string({ charset: "alpha", maxLen: 3 })],
});
