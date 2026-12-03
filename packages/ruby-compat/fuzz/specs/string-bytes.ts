import { bytes } from "../../lib/string/bytes.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#bytes",
  ts: (s: string) => bytes(s),
  rb: "->(s) { s.bytes }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
