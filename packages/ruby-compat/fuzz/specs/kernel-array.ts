import { rbFArray } from "../../lib/array.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Kernel#Array",
  ts: (x: unknown) => rbFArray(x),
  rb: "->(x) { Array(x) }",
  args: [
    gen.oneOf(
      gen.any(),
      gen.array(gen.any()),
      gen.hash(gen.string({ charset: "alpha", maxLen: 3 }), gen.any()),
    ),
  ],
});
