import { cmp } from "../../lib/comparable.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Integer#<=>",
  ts: (a: unknown, b: unknown) => cmp(a, b),
  rb: "->(a, b) { a <=> b }",
  args: [
    gen.oneOf(gen.oneOf(gen.int({ min: -50, max: 50 }), gen.float()), gen.string()),
    gen.oneOf(gen.oneOf(gen.int({ min: -50, max: 50 }), gen.float()), gen.string()),
  ],
});
