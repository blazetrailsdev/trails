import { strip } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#strip",
  ts: (s: string) => strip(s),
  rb: "->(s) { s.strip }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
