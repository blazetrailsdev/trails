import { StringScanner } from "../../lib/string-scanner.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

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
  args: [gen.oneOf(gen.string({ charset: "ascii", maxLen: 12 }), gen.string({ charset: "any" }))],
});
