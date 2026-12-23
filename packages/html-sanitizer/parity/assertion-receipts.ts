import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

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
};

export const crass: Record<string, AssertionReceipt[]> = {
  "crass:test_serialization.rb › Serialization › should serialize caller-constructed nodes with non-string or non-UTF-8 values":
    [185, 210].map((line) => ({
      kind: "assert_equal",
      value: null,
      as: null,
      reason: `test_serialization.rb:${line} stringifies invalid UTF-8 bytes (\`"\\xFF".b\`, \`"caf\\xE9".b\`) — a JS string holds no raw bytes and carries no encoding tag (docs/porting/strings.md, "A String has no encoding tag either")`,
    })),
};
