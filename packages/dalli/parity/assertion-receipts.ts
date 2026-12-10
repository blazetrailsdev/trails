import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

export const dalli: Record<string, AssertionReceipt[]> = {
  "dalli:integration/test_operations.rb › operations › using the  protocol › touch › returns true on a hit":
    [
      {
        kind: "assert_equal",
        value: "s:Response error 129: Unknown command",
        as: null,
        reason:
          "integration/test_operations.rb:131-133 asserts in a `rescue Dalli::DalliError` arm for memcached older than 1.4.8; Dalli 5 requires memcached 1.6+, so the arm is unreachable and vitest/no-conditional-expect forbids an expect inside it",
      },
    ],
};
