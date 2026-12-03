import { graphemeClusters } from "../../lib/string/each.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#grapheme_clusters",
  ts: (s: string) => graphemeClusters(s),
  rb: "->(s) { s.grapheme_clusters }",
  args: [gen.oneOf(gen.string(), gen.string({ charset: "any" }))],
});
