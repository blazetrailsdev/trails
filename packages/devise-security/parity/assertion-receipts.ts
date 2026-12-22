import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

const invalidMessage = (line: string): AssertionReceipt[] => [
  {
    kind: "assert_equal",
    value: "s:Invalid Email or password.",
    as: "assert_equal",
    reason: `controllers/test_captcha_controller.rb:${line} asserts Devise 4's message; the vendored Devise 5 downcases the key (vendor/devise/v5.0.4/lib/devise/failure_app.rb:114-124), so the port asserts "Invalid email or password."`,
  },
];

export const deviseSecurity: Record<string, AssertionReceipt[]> = {
  "devise-security:controllers/test_captcha_controller.rb › TestWithCaptcha › When captcha is valid, it runs as normal":
    invalidMessage("38"),
  "devise-security:controllers/test_captcha_controller.rb › TestWithoutCaptcha › When captcha is not enabled, it is not inserted":
    invalidMessage("58"),
  "devise-security:test_session_limitable.rb › TestSessionLimitable › includes Devise::Models::Compatibility":
    [
      {
        kind: "assert_kind_of",
        value: null,
        as: "assert",
        reason:
          "test_session_limitable.rb:28 asserts `kind_of?` a module; `instanceof` reads only the prototype chain, which holds no included module, so the port asserts `rbObjIsKindOf`",
      },
    ],
};
