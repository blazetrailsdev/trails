import { PP } from "../../lib/pp.js";
import { gen, type Gen } from "../gen.js";
import { defineSpec } from "../spec.js";

const scalar = gen.oneOf(
  gen.nil(),
  gen.bool(),
  gen.int(),
  gen.float({ integral: false }),
  gen.string({ charset: "alpha", maxLen: 12 }),
);
const nested = (depth: number): Gen =>
  depth === 0
    ? scalar
    : gen.oneOf(
        scalar,
        gen.array(nested(depth - 1), 6),
        gen.hash(gen.string({ charset: "alpha", maxLen: 6 }), nested(depth - 1), 5),
      );

export default defineSpec({
  name: "PP.pp",
  ts: (x: unknown, width: number) => {
    const out = {
      buf: "",
      write(s: string) {
        this.buf += s;
      },
    };
    const printed = PP.pp(x, out, width);
    if (printed instanceof Promise) throw new TypeError("PP.pp answered a promise");
    return printed.buf;
  },
  rb: "->(x, width) { PP.pp(x, +'', width) }",
  rbSetup: 'require "pp"',
  args: [
    gen.oneOf(
      gen.array(nested(3), 6),
      gen.hash(gen.string({ charset: "alpha", maxLen: 6 }), nested(3), 5),
    ),
    gen.int({ min: 1, max: 79, edges: false }),
  ],
  count: 2000,
});
