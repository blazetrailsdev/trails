import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#each_char",
  ts: (s: string) => {
    const r: unknown[] = [];
    rbStrSend(s, "eachChar", (x: unknown) => r.push(x));
    return r;
  },
  rb: "->(s) { r = []; s.each_char { |x| r << x }; r }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
