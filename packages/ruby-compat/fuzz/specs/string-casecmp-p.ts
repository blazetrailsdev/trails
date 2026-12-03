import { isCasecmp } from "../../lib/string/case-mapping.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#casecmp?",
  ts: (a: string, b: unknown) => isCasecmp(a, b),
  rb: "->(a, b) { a.casecmp?(b) }",
  args: [
    gen.oneOf(gen.string(), gen.string({ charset: "any" })),
    gen.oneOf(gen.string(), gen.int({ min: -50, max: 50 }), gen.nil()),
  ],
});
