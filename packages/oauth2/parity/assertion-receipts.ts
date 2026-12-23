import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

export const oauth2: Record<string, AssertionReceipt[]> = {
  "oauth2:oauth2/client_spec.rb › #authorize_url › when space included › encoded as %20": [
    {
      kind: "expect_to_include",
      value: "s:email+profile",
      as: null,
      reason:
        'oauth2/client_spec.rb:575 `expect(subject).to include "email+profile"` is the `else` arm of `Faraday::VERSION >= "1.0.0"`; trails has no Faraday gem version to branch on, and the port makes the assertion of the arm that runs',
    },
  ],
  "oauth2:oauth2/strategy/assertion_spec.rb › #get_token › assembling a JWT assertion › with bad encoding params › non-supported algorithms › raises JWT::EncodeError":
    [
      {
        kind: "expect_to_raise_error",
        value: null,
        as: null,
        reason:
          "oauth2/strategy/assertion_spec.rb:135 `raise_error(NotImplementedError)` is the `else` arm of a JWT gem version check (`>= 2.4`); trails ports one JWT version, and the port makes the assertion of the arm that runs",
      },
    ],
};
