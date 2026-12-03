import { rbStrPartition } from "../../lib/string/sub.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#partition",
  ts: (s: string, t: unknown) => rbStrPartition(s, t),
  rb: "->(s, t) { s.partition(t) }",
  args: [gen.string({ charset: "alpha", maxLen: 8 }), gen.string({ charset: "alpha", maxLen: 3 })],
});
