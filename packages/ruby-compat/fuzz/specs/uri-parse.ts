import { rbModName } from "../../lib/object.js";
import { URI } from "../../lib/uri.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";
import type { Wire } from "../wire.js";

const URIS = [
  "http://example.com/a?b=c#d",
  "https://u:p@h:8080/p",
  "HTTP://EXAMPLE.COM:80/",
  "mailto:a@b.c",
  "ftp://x/y;type=a",
  "/relative/path",
  "//host/path",
  "urn:isbn:123",
  "http://[::1]:8080/",
  "http://[v1.x]/",
  "http://exa mple.com",
  "http://h/%zz",
  "file:///etc/hosts",
  "ws://h:/p",
  "?q",
  "#f",
  "a:b:c",
  "http://h:99999999999999999999/",
  "",
];

export default defineSpec({
  name: "URI.parse",
  ts: (u: string) => {
    const uri = URI.parse(u);
    return [
      rbModName(uri.constructor),
      uri.scheme,
      uri.userinfo,
      uri.host,
      uri.port,
      uri.path,
      uri.opaque,
      uri.query,
      uri.fragment,
      uri.toString(),
    ];
  },
  rb: "->(u) { uri = URI.parse(u); [uri.class.name, uri.scheme, uri.userinfo, uri.host, uri.port, uri.path, uri.opaque, uri.query, uri.fragment, uri.to_s] }",
  rbSetup: 'require "uri"',
  permanent: [
    {
      match: (_args, ts, rb) =>
        ts.ok &&
        rb.ok &&
        ts.inspect.startsWith('["URI::Generic"') &&
        /^\["URI::(?:FTP|File|MailTo|WS|WSS|LDAP|LDAPS)"/.test(rb.inspect),
      receipt: "CONVERGEABLE uri-scheme-classes-ftp-file-mailto-ws-ldap",
    },
    {
      match: (_args, ts, rb) =>
        ts.ok && rb.ok && /, (\d{16,}), /.test(rb.inspect) && ts.inspect !== rb.inspect,
      receipt: "CONVERGEABLE uri-port-bignum",
    },
  ],
  args: [
    gen.oneOf(
      gen.constant(...URIS.map((v): Wire => ({ t: "str", v }))),
      gen.string({ charset: "ascii", maxLen: 12 }),
    ),
  ],
});
