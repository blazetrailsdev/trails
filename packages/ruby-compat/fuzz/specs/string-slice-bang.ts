import { Range } from "../../lib/range.js";
import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#slice!",
  ts: (s: string, kind: string, t: string, i: number, j: number) => {
    const shapes: Record<string, unknown[]> = {
      int2: [i, j],
      int: [i],
      str: [t],
      range: [new Range(i, j)],
      re: [new RegExp(`(${t})(x)?`), j],
      re1: [new RegExp(t)],
      strint: [t, i],
    };
    return rbStrSend(s, "sliceBang", ...shapes[kind]);
  },
  rb: `->(s, kind, t, i, j) {
    a = case kind; when "int2" then [i, j]; when "int" then [i]; when "str" then [t]; when "range" then [i..j]; when "re" then [Regexp.new("(#{t})(x)?"), j]; when "re1" then [Regexp.new(t)]; when "strint" then [t, i]; end
    s = s.dup
    [s.public_send(:slice!, *a), s]
  }`,
  args: [
    gen.string({ charset: "alpha", maxLen: 8 }),
    gen.constant(
      ...["int2", "int", "str", "range", "re", "re1", "strint"].map((v) => ({
        t: "str" as const,
        v,
      })),
    ),
    gen.string({ charset: "alpha", maxLen: 2 }),
    gen.int({ min: -10, max: 10 }),
    gen.int({ min: -3, max: 6 }),
  ],
});
