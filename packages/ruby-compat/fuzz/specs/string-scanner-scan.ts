import { StringScanner } from "../../lib/string-scanner.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import { wireEqual, type Wire } from "../wire.js";

export default defineSpec({
  name: "StringScanner#scan",
  ts: (s: string) => {
    const ss = new StringScanner(s);
    const out: unknown[] = [];
    while (!ss.isEos()) {
      const t =
        ss.scan(/[A-Za-z0-9_]+/u) ??
        ss.scan(/[ \t\r\n\f\v]+/u) ??
        ss.scan(/[^A-Za-z0-9_ \t\r\n\f\v]{1,2}/u) ??
        ss.getch();
      out.push([t, ss.pos, ss.matched(), ss.preMatch()]);
    }
    return out;
  },
  rb: `->(s) {
    ss = StringScanner.new(s)
    out = []
    until ss.eos?
      t = ss.scan(/[A-Za-z0-9_]+/) || ss.scan(/[ \\t\\r\\n\\f\\v]+/) || ss.scan(/[^A-Za-z0-9_ \\t\\r\\n\\f\\v]{1,2}/) || ss.getch
      out << [t, ss.pos, ss.matched, ss.pre_match]
    end
    out
  }`,
  rbSetup: 'require "strscan"',
  permanent: [
    {
      match: (_args, ts, rb) => {
        if (!ts.ok || !rb.ok || ts.wire.t !== "arr" || rb.wire.t !== "arr") return false;
        const rows = (w: Wire) => (w as { v: { v: Wire[] }[] }).v.map((r) => r.v);
        const t = rows(ts.wire);
        const r = rows(rb.wire);
        const text = (w: Wire) => (w.t === "str" ? w.v : "");
        return (
          t.length === r.length &&
          t.every(
            (row, i) =>
              [0, 2, 3].every((j) => wireEqual(row[j], r[i][j])) &&
              Number((r[i][1] as { v: string }).v) ===
                new TextEncoder().encode(text(r[i][3]) + text(r[i][2])).length,
          )
        );
      },
      receipt: "CONVERGEABLE string-scanner-pos-is-byte-offset",
    },
  ],
  args: [gen.oneOf(gen.string({ charset: "ascii", maxLen: 12 }), gen.string({ charset: "any" }))],
});
