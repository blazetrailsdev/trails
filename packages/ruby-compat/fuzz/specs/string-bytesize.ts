import { rbStrBytesize } from "../../lib/string/byte-methods.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#bytesize",
  ts: (s: string) => rbStrBytesize(s),
  rb: "->(s) { s.bytesize }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
