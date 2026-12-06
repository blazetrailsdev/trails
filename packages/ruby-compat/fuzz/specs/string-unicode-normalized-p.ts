import "../../lib/unicode-normalize/normalize.js";
import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#unicode_normalized?",
  ts: (s: string, form: string) => rbStrSend(s, "isUnicodeNormalized", `:${form}`)[0],
  rb: "->(s, form) { s.unicode_normalized?(form.to_sym) }",
  args: [
    gen.string(),
    gen.constant(...["nfc", "nfd", "nfkc", "nfkd"].map((v) => ({ t: "str" as const, v }))),
  ],
});
