import { kernelHash } from "../../lib/kernel-hash.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Kernel#Hash",
  ts: (x: unknown) => kernelHash(x),
  rb: "->(x) { Hash(x) }",
  args: [
    gen.oneOf(
      gen.any(),
      gen.array(gen.any()),
      gen.hash(gen.string({ charset: "alpha", maxLen: 3 }), gen.any()),
    ),
  ],
});
