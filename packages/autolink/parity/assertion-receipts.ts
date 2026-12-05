import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

export const autolink: Record<string, AssertionReceipt[]> = {
  "autolink:test_rails_autolink.rb › TestRailsAutolink › auto link": [
    {
      kind: "assert_equal",
      value: "s:<p>\u00A0text-after-nonbreaking-space</p>",
      as: null,
      reason:
        "test_rails_autolink.rb:292-294 sanitizes through `Rails::HTML4::SafeListSanitizer`, whose libxml2 serializer writes U+00A0 as the character; trails' HTML4 sanitizer serializes through nokogiri's parse5 serializer, whose `_outputEscapedString` (packages/nokogiri/lib/html5/node.ts:611-622) writes it as `&nbsp;`, and `AUTO_LINK_RE` runs through the entity. CONVERGEABLE html4-sanitizer-serializes-nbsp-as-entity.",
    },
  ],
};
