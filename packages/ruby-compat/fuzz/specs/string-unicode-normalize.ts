import "../../lib/unicode-normalize/normalize.js";
import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#unicode_normalize",
  ts: (s: string, form: string) => rbStrSend(s, "unicodeNormalize", `:${form}`),
  rb: "->(s, form) { s = s.dup; [s.unicode_normalize(form.to_sym), s] }",
  args: [
    gen.oneOf(gen.string(), gen.string({ charset: "any" })),
    gen.constant(...["nfc", "nfd", "nfkc", "nfkd"].map((v) => ({ t: "str" as const, v }))),
  ],
});
