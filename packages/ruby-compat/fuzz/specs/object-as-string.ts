import { rbObjAsString } from "../../lib/object.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String interpolation",
  ts: (x: unknown) => rbObjAsString(x),
  rb: '->(x) { "#{x}" }',
  args: [
    gen.oneOf(
      gen.any(),
      gen.array(gen.any()),
      gen.hash(gen.string({ charset: "alpha", maxLen: 3 }), gen.any()),
    ),
  ],
});
