import { stringInspect } from "../../lib/string/inspect.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#inspect",
  ts: (s: string) => stringInspect(s),
  rb: "->(s) { s.inspect }",
  args: [
    gen.oneOf(
      gen.oneOf(gen.string(), gen.string({ charset: "any" })),
      gen.string({ charset: "ascii" }),
    ),
  ],
});
