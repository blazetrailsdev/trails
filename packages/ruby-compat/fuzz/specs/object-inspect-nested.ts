import { rbInspect } from "../../lib/object.js";
import { gen, type Gen } from "../gen.js";
import { defineSpec } from "../spec.js";

const scalar = gen.oneOf(
  gen.nil(),
  gen.bool(),
  gen.int(),
  gen.float({ integral: false }),
  gen.string(),
);
const nested = (depth: number): Gen =>
  depth === 0
    ? scalar
    : gen.oneOf(
        scalar,
        gen.array(nested(depth - 1)),
        gen.hash(gen.string({ charset: "alpha", maxLen: 6 }), nested(depth - 1)),
      );

export default defineSpec({
  name: "Array#inspect / Hash#inspect, nested",
  ts: (x: unknown) => rbInspect(x),
  rb: "->(x) { x.inspect }",
  args: [
    gen.oneOf(
      gen.array(nested(3)),
      gen.hash(gen.string({ charset: "alpha", maxLen: 6 }), nested(3)),
    ),
  ],
  count: 2000,
});
