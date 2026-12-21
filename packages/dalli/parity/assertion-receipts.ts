import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

const latin1 = (line: number, value: string | null): AssertionReceipt => ({
  kind: "assert_equal",
  value,
  as: null,
  reason: `integration/test_serializer.rb:${line} \`assert_equal\` — the assertion belongs to the ISO-8859-1 section (a Latin-1 String set at :48 must go through the serializer), and a JS string carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either"), so no non-UTF-8, non-binary string exists to send through the serializer`,
});

export const dalli: Record<string, AssertionReceipt[]> = {
  "dalli:integration/test_serializer.rb › Serializer configuration › using the  protocol › skips the serializer for simple strings when string_fastpath is enabled":
    [latin1(51, "n:1"), latin1(52, null), latin1(53, null), latin1(66, null), latin1(67, null)],
};
