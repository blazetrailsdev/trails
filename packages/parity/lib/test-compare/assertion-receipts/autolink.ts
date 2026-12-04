import type { AssertionReceipt } from "../assertion-receipts.js";

export const autolink: Record<string, AssertionReceipt[]> = {
  "autolink:test_rails_autolink.rb › TestRailsAutolink › auto link": [
    {
      kind: "assert_equal",
      value: "s:<p>\u00A0text-after-nonbreaking-space</p>",
      as: null,
      reason:
        'test_rails_autolink.rb:292-294 sanitizes through `Rails::HTML4::SafeListSanitizer`, whose libxml2 serializer writes U+00A0 as the character; trails\' nokogiri is parse5-only (packages/actionpack/CLAUDE.md, "DOM testing is HTML5 only"), so the HTML4 sanitizer writes `&nbsp;` and `AUTO_LINK_RE` runs through it. CONVERGEABLE html4-sanitizer-serializes-nbsp-as-entity.',
    },
  ],
};
