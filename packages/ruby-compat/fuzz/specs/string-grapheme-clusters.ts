import { graphemeClusters } from "../../lib/string/each.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#grapheme_clusters",
  ts: (s: string) => graphemeClusters(s),
  rb: "->(s) { s.grapheme_clusters }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
  permanent: [
    {
      match: (s: string) => s.includes(":"),
      receipt:
        'PERMANENT CLAUDE.md "A Ruby Symbol is a JS string, never a JS `Symbol`": a String ":" inspects as the Symbol :""',
    },
    {
      match: (s: string) => /[^\0-\x7f]/u.test(s),
      receipt: "CONVERGEABLE grapheme-clusters-port-mri-grapheme-rules",
    },
  ],
});
