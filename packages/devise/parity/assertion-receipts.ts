import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

const reason = (line: string): string =>
  `failure_app_test.rb:${line} \`assert_match\` sits in the \`else\` arm of \`Devise::Test.rails71_and_up?\`, the redirect body Rails < 7.1 rendered; trails reports Rails 8, so the arm is never taken and the port asserts the 7.1 arm's \`assert_empty\` only (vitest/no-conditional-in-test)`;

const webrat = (line: string, file = "authenticatable_test.rb"): AssertionReceipt[] => [
  {
    kind: "assert_raise",
    value: null,
    as: "assert_empty",
    reason: `integration/${file}:${line} asserts webrat's \`Webrat::NotFoundError\`; webrat is not ported, and CONTRIBUTING.md, "Porting a webrat call", spells the step as a \`queryAll*\` query with no match`,
  },
];

export const devise: Record<string, AssertionReceipt[]> = {
  "devise:failure_app_test.rb › FailureTest › When redirecting › set up a default message": [
    { kind: "assert_match", value: null, as: null, reason: reason("241") },
    { kind: "assert_match", value: null, as: null, reason: reason("242") },
    { kind: "assert_match", value: null, as: null, reason: reason("243") },
  ],
  "devise:integration/authenticatable_test.rb › AuthenticationWithScopedViewsTest › renders the scoped view if turned on and view is available":
    webrat("394"),
  "devise:integration/authenticatable_test.rb › AuthenticationWithScopedViewsTest › renders the scoped view if turned on in a specific controller":
    webrat("404"),
  "devise:integration/lockable_test.rb › LockTest › unlocked pages should not be available if email strategy is disabled":
    webrat("76", "lockable_test.rb"),
};
