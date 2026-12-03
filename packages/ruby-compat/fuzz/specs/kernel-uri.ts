import { kernelURI } from "../../lib/uri/common.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "Kernel#URI",
  ts: (u: unknown) => String(kernelURI(u)),
  rb: "->(u) { URI(u).to_s }",
  rbSetup: 'require "uri"',
  args: [
    gen.oneOf(
      gen.constant(
        ...[
          "http://example.com/a?b=c#d",
          "https://u:p@h:8080/p",
          "mailto:a@b.c",
          "ftp://x/y;type=a",
          "/relative/path",
          "//host/path",
          "urn:isbn:123",
          "http://[::1]/",
          "http://exa mple.com",
          "%zz",
          "",
        ].map((v) => ({ t: "str" as const, v })),
      ),
      gen.string({ maxLen: 10 }),
    ),
  ],
});
