import { rbEqual } from "../../lib/rb-equal.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Object#==",
  ts: (a: unknown, b: unknown) => rbEqual(a, b),
  rb: "->(a, b) { a == b }",
  args: [
    gen.oneOf(
      gen.any(),
      gen.array(gen.any()),
      gen.hash(gen.string({ charset: "alpha", maxLen: 3 }), gen.any()),
    ),
    gen.oneOf(
      gen.any(),
      gen.array(gen.any()),
      gen.hash(gen.string({ charset: "alpha", maxLen: 3 }), gen.any()),
    ),
  ],
});
