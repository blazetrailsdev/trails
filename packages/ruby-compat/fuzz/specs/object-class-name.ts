import { rbObjClassname } from "../../lib/object.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Object#class.name",
  ts: (x: unknown) => rbObjClassname(x),
  rb: "->(x) { x.class.name }",
  args: [
    gen.oneOf(
      gen.any(),
      gen.array(gen.any()),
      gen.hash(gen.string({ charset: "alpha", maxLen: 3 }), gen.any()),
    ),
  ],
});
