import { kernelFloat } from "../../lib/kernel-float.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Kernel#Float",
  ts: (x: unknown) => kernelFloat(x),
  rb: "->(x) { Float(x) }",
  args: [
    gen.oneOf(gen.string({ charset: "digits", maxLen: 8 }), gen.int(), gen.float(), gen.nil()),
  ],
});
