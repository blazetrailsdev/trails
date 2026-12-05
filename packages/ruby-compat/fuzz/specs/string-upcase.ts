import { upcase } from "../../lib/string/case-mapping.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#upcase",
  ts: (s: string) => upcase(s, []),
  rb: "->(s) { s.upcase }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
