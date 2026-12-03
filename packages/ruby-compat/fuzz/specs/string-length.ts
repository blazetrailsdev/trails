import { strlen } from "../../lib/string/support.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#length",
  ts: (s: string) => strlen(s),
  rb: "->(s) { s.length }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
