import { rbStrCmp } from "../../lib/string/support.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#<=>",
  ts: (a: string, b: string) => rbStrCmp(a, b),
  rb: "->(a, b) { a <=> b }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" })), gen.string()],
});
