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
      match: (_args, ts, rb) =>
        !ts.ok && ts.error_class === "TypeError" && !rb.ok && rb.error_class === "NoMethodError",
      receipt: "CONVERGEABLE ruby-compat-nil-receiver-raises-no-method-error",
    },
  ],
});
