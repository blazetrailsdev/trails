import type { AssertionReceipt } from "../assertion-receipts.js";

export const loofah: Record<string, AssertionReceipt[]> = {
  "loofah:integration/test_scrubbers.rb › IntegrationTestScrubbers › #serialize › generate HTML": [
    {
      kind: "assert_match",
      value: null,
      as: null,
      reason:
        'integration/test_scrubbers.rb:366 `assert_match(/<!DOCTYPE/, string)` is the HTML4 / libxml2 arm of `if html5? || Nokogiri.jruby?`; trails ports Loofah for HTML5 only (packages/actionpack/CLAUDE.md, "DOM testing is HTML5 only"), so only the `refute_match` arm runs',
    },
  ],
  "loofah:integration/test_scrubbers.rb › IntegrationTestScrubbers › #to_s › generate HTML": [
    {
      kind: "assert_match",
      value: null,
      as: null,
      reason:
        'integration/test_scrubbers.rb:345 `assert_match(/<!DOCTYPE/, string)` is the HTML4 / libxml2 arm of `if html5? || Nokogiri.jruby?`; trails ports Loofah for HTML5 only (packages/actionpack/CLAUDE.md, "DOM testing is HTML5 only"), so only the `refute_match` arm runs',
    },
  ],
  "loofah:integration/test_html.rb › IntegrationTestHtml › html5 fragment › #to_s › includes header tags (like style)":
    [
      {
        kind: "assert_equal",
        value: null,
        as: null,
        reason:
          'integration/test_html.rb:16 `assert_equal(expected, Nokogiri::HTML4::DocumentFragment.parse(html).to_s)` checks the HTML4 parser; trails ports Loofah for HTML5 only (packages/actionpack/CLAUDE.md, "DOM testing is HTML5 only"), so only the Loofah and `Nokogiri::HTML5` assertions run',
      },
    ],
};
