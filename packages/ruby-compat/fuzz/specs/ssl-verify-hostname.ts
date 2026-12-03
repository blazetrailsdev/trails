import { verifyHostname } from "../../lib/openssl.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "OpenSSL::SSL.verify_hostname",
  ts: (h: string, san: string) => verifyHostname(h, san),
  rb: "->(h, san) { OpenSSL::SSL.send(:verify_hostname, h, san) }",
  rbSetup: 'require "openssl"',
  args: [
    gen.oneOf(
      gen.constant(
        ...[
          "example.com",
          "www.example.com",
          "a.b.example.com",
          "EXAMPLE.com",
          "*.example.com",
          "w*.example.com",
          "*w.example.com",
          "xn--*.example.com",
          "*",
          "*.com",
          "foo.*.example.com",
          "localhost",
          "",
        ].map((v) => ({ t: "str" as const, v })),
      ),
      gen.string({ charset: "alpha", maxLen: 6 }),
    ),
    gen.oneOf(
      gen.constant(
        ...[
          "example.com",
          "www.example.com",
          "a.b.example.com",
          "EXAMPLE.com",
          "*.example.com",
          "w*.example.com",
          "*w.example.com",
          "xn--*.example.com",
          "*",
          "*.com",
          "foo.*.example.com",
          "localhost",
          "",
        ].map((v) => ({ t: "str" as const, v })),
      ),
      gen.string({ charset: "alpha", maxLen: 6 }),
    ),
  ],
});
