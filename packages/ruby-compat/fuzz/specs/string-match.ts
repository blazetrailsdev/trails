import type { MatchData } from "../../lib/match-data.js";
import { rbStrSend } from "../../lib/string/method-table.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#match",
  ts: (s: string, t: string, pos: number) =>
    (rbStrSend(s, "match", t, pos)[0] as MatchData | null)?.toA() ?? null,
  rb: "->(s, t, pos) { s.match(t, pos)&.to_a }",
  args: [
    gen.string({ charset: "alpha", maxLen: 8 }),
    gen.string({ charset: "alpha", maxLen: 2 }),
    gen.int({ min: -10, max: 10 }),
  ],
});
