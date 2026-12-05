import { rbStrUpto } from "../../lib/string/each.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#upto",
  ts: (a: string, b: string, excl: boolean) => {
    const out: unknown[] = [];
    rbStrUpto({ string: a }, b, excl, (x: unknown) => out.push(x));
    return out;
  },
  rb: "->(a, b, excl) { r = []; a.upto(b, excl) { |x| r << x }; r }",
  args: [
    gen.oneOf(
      gen.string({ charset: "alpha", maxLen: 2, edges: false }),
      gen.string({ charset: "digits", maxLen: 2, edges: false }),
    ),
    gen.oneOf(
      gen.string({ charset: "alpha", maxLen: 2, edges: false }),
      gen.string({ charset: "digits", maxLen: 2, edges: false }),
    ),
    gen.constant({ t: "bool", v: true }, { t: "bool", v: false }),
  ],
});
