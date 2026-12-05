import { scrub } from "../../lib/string/scrub.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#scrub",
  ts: (s: string) => scrub(s),
  rb: "->(s) { s.scrub }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
