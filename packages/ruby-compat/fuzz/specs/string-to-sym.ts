import { stringToSym } from "../../lib/symbol.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#to_sym",
  ts: (s: string) => stringToSym(s),
  rb: "->(s) { s.to_sym }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
