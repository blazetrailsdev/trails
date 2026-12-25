import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

export const crass: Record<string, AssertionReceipt[]> = {
  "crass:test_serialization.rb › Serialization › should serialize caller-constructed nodes with non-string or non-UTF-8 values":
    [185, 210].map((line) => ({
      kind: "assert_equal",
      value: null,
      as: null,
      reason: `test_serialization.rb:${line} stringifies invalid UTF-8 bytes (\`"\\xFF".b\`, \`"caf\\xE9".b\`) — a JS string holds no raw bytes and carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either")`,
    })),
};
