import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#%",
  ts: (s: string, a: unknown[]) => rbStrSend(s, "format", a)[0],
  rb: "->(s, a) { s % a }",
  args: [
    gen.constant(
      ...[
        "%d",
        "%5d|%-5d",
        "%05d",
        "%+d",
        "%x|%o|%b",
        "%s-%s",
        "%-4s|",
        "%%|%d",
        "%.2f",
        "%e",
        "%c",
        "%3$d %1$d",
      ].map((v) => ({ t: "str" as const, v })),
    ),
    gen.array(gen.int({ min: -300, max: 300 }), 3),
  ],
});
