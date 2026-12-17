import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

export const hashie: Record<string, AssertionReceipt[]> = {
  "hashie:hashie/utils_spec.rb › .safe_dup › duplicates other values": [
    {
      kind: "expect_not_to_be",
      value: null,
      as: null,
      reason:
        'hashie/utils_spec.rb:44 `expect(described_class.safe_dup(value)).not_to be(value)` — a JS string has no identity (docs/porting/strings.md, "Ruby Strings are JS string primitives")',
    },
  ],
};
