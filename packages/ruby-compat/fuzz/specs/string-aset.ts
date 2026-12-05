import { Range } from "../../lib/range.js";
import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#[]=",
  ts: (s: string, kind: string, t: string, i: number, j: number) => {
    const shapes: Record<string, unknown[]> = {
      int3: [i, j, t],
      int2: [i, t],
      str: [t, t],
      range: [new Range(i, j), t],
      re: [new RegExp(t), t],
      re3: [new RegExp(`(${t})(x)?`), j, t],
    };
    return rbStrSend(s, "set", ...shapes[kind]);
  },
  rb: `->(s, kind, t, i, j) {
    a = case kind; when "int3" then [i, j, t]; when "int2" then [i, t]; when "str" then [t, t]; when "range" then [i..j, t]; when "re" then [Regexp.new(t), t]; when "re3" then [Regexp.new("(#{t})(x)?"), j, t]; end
    s = s.dup
    [s.public_send(:[]=, *a), s]
  }`,
  args: [
    gen.string({ charset: "alpha", maxLen: 8 }),
    gen.constant(
      ...["int3", "int2", "str", "range", "re", "re3"].map((v) => ({ t: "str" as const, v })),
    ),
    gen.string({ charset: "alpha", maxLen: 2 }),
    gen.int({ min: -10, max: 10 }),
    gen.int({ min: -3, max: 6 }),
  ],
});
