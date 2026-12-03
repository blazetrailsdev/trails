import { rbWarningSAref } from "../../lib/kernel-warn.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Warning.[]",
  ts: (c: string) => rbWarningSAref(`:${c}`),
  rb: "->(c) { Warning[c.to_sym] }",
  args: [
    gen.oneOf(
      gen.constant(
        ...["deprecated", "experimental", "performance", "strict_unused_block", "bogus"].map(
          (v) => ({ t: "str" as const, v }),
        ),
      ),
    ),
  ],
});
