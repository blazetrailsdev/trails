import { rstrip } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#rstrip",
  ts: (s: string) => rstrip(s),
  rb: "->(s) { s.rstrip }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
