import { rbEql } from "../../lib/rb-equal.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Object#eql?",
  ts: (a: unknown, b: unknown) => rbEql(a, b),
  rb: "->(a, b) { a.eql?(b) }",
  args: [
    gen.oneOf(
      gen.oneOf(gen.int({ min: -50, max: 50 }), gen.float()),
      gen.string({ charset: "alpha", maxLen: 3 }),
    ),
    gen.oneOf(
      gen.oneOf(gen.int({ min: -50, max: 50 }), gen.float()),
      gen.string({ charset: "alpha", maxLen: 3 }),
    ),
  ],
});
