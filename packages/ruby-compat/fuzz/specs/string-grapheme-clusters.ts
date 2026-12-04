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
      match: (_args, ts, rb) => {
        const joined = (o: typeof ts) =>
          o.ok && o.wire.t === "arr"
            ? o.wire.v.map((w) => (w.t === "str" ? w.v : "\0")).join("")
            : null;
        return joined(ts) !== null && joined(ts) === joined(rb);
      },
      receipt: "CONVERGEABLE grapheme-clusters-port-mri-grapheme-rules",
    },
  ],
});
