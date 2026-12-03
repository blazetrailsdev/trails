import { rbStrDump } from "../../lib/string/convert.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#dump",
  ts: (s: string) => rbStrDump(s),
  rb: "->(s) { s.dump }",
  args: [
    gen.oneOf(
      gen.oneOf(gen.string(), gen.string({ charset: "any" })),
      gen.string({ charset: "ascii" }),
    ),
  ],
});
