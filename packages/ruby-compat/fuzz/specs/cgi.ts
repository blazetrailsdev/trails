import { CGI } from "../../lib/cgi.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

const METHODS = {
  escape: (s: string) => CGI.escape(s),
  unescape: (s: string) => CGI.unescape(s),
  escapeHTML: (s: string) => CGI.escapeHTML(s),
  unescapeHTML: (s: string) => CGI.unescapeHTML(s),
} as const;

const ESCAPED = [
  "a%20b",
  "a+b",
  "%E3%81%82",
  "%zz",
  "%",
  "%4",
  "&amp;&lt;&gt;&quot;&#39;",
  "&#x41;&#65;&#0;&#x110000;",
  "&apos;&nbsp;&AMP;",
  "&#12354;",
  "&#xD800;",
];

export default defineSpec({
  name: "CGI.escape",
  ts: (m: keyof typeof METHODS, s: string) => METHODS[m](s),
  rb: "->(m, s) { CGI.public_send(m, s) }",
  rbSetup: 'require "cgi"',
  permanent: [
    {
      match: (_args, ts, rb) =>
        ts.ok && rb.ok && ts.inspect === rb.inspect && /\\xED\\x[AB]/.test(rb.inspect),
      receipt:
        'PERMANENT docs/porting/strings.md, "A String has no encoding tag either": a lone surrogate is the JS string for a broken UTF-8 one',
    },
  ],
  args: [
    gen.constant(...Object.keys(METHODS).map((v): Wire => ({ t: "str", v }))),
    gen.oneOf(
      gen.constant(...ESCAPED.map((v): Wire => ({ t: "str", v }))),
      gen.string({ charset: "ascii", maxLen: 12 }),
      gen.string({ charset: "any" }),
    ),
  ],
});
