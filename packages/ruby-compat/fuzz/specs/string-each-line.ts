import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#each_line",
  ts: (s: string, sep: string, chomp: boolean) => {
    const r: unknown[] = [];
    rbStrSend(s, "eachLine", sep, { chomp }, (x: unknown) => r.push(x));
    return r;
  },
  rb: "->(s, sep, chomp) { r = []; s.each_line(sep, chomp: chomp) { |x| r << x }; r }",
  args: [
    gen.string({ maxLen: 12 }),
    gen.constant(...["\n", "", "a", "ab", "\r\n"].map((v) => ({ t: "str" as const, v }))),
    gen.constant({ t: "bool", v: true }, { t: "bool", v: false }),
  ],
});
