import { downcase } from "../../lib/string/case-mapping.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#downcase",
  ts: (s: string) => downcase(s, []),
  rb: "->(s) { s.downcase }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
