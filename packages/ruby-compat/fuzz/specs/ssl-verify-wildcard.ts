import { verifyWildcard } from "../../lib/openssl.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "OpenSSL::SSL.verify_wildcard",
  ts: (d: string, san: string) => verifyWildcard(d, san),
  rb: "->(d, san) { OpenSSL::SSL.send(:verify_wildcard, d, san) }",
  rbSetup: 'require "openssl"',
  args: [
    gen.oneOf(
      gen.constant(
        ...["www", "w", "ww", "xn--a", "foo", ""].map((v) => ({ t: "str" as const, v })),
      ),
    ),
    gen.oneOf(
      gen.constant(
        ...["*", "w*", "*w", "w*w", "xn--*", "f*o", ""].map((v) => ({ t: "str" as const, v })),
      ),
    ),
  ],
  permanent: [
    {
      match: (_d: string, san: string) => san === "",
      receipt:
        'PERMANENT CLAUDE.md "Ruby protocol methods with a different JS mechanism": a method read off nil is a TypeError where Ruby raises NoMethodError',
    },
  ],
});
