import { capitalize } from "../../lib/string/case-mapping.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#capitalize",
  ts: (s: string) => capitalize(s, []),
  rb: "->(s) { s.capitalize }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
