import { deleteSuffix } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#delete_suffix",
  ts: (s: string, t: unknown) => deleteSuffix(s, t),
  rb: "->(s, t) { s.delete_suffix(t) }",
  args: [
    gen.string({ charset: "alpha", maxLen: 3 }),
    gen.oneOf(gen.string({ charset: "alpha", maxLen: 3 }), gen.nil()),
  ],
});
