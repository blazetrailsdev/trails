import { rbInspect } from "../../lib/object.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Object#inspect",
  ts: (x: unknown) => rbInspect(x),
  rb: "->(x) { x.inspect }",
  args: [
    gen.oneOf(
      gen.any(),
      gen.array(gen.any()),
      gen.hash(gen.string({ charset: "alpha", maxLen: 4 }), gen.any()),
    ),
  ],
});
