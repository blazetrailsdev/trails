import type { AssertionReceipt } from "../../../packages/parity/lib/test-compare/assertion-receipts.js";

const CSP = "chat:integration/content_security_policy_test.rb › ContentSecurityPolicyTest › ";

const VITE =
  'docs/porting/out-of-scope.md, "importmap-rails and propshaft are out of scope; JavaScript is served by Vite (`vite_rails`)"';

const propshaft = (line: number, value: string): AssertionReceipt => ({
  kind: "assert_includes",
  value: `s:${value}`,
  as: "assert_includes",
  reason: `integration/content_security_policy_test.rb:${line} names propshaft's \`/assets/\` directory; the port asserts the same source under Vite's output directory. ${VITE}`,
});

export const chat: Record<string, AssertionReceipt[]> = {
  [`${CSP}an asset host whose path contains the asset directory is limited to the directory it serves`]:
    [propshaft(65, "https://cdn.example.test/assets/assets/")],
  [`${CSP}enforcing policy allows exactly the inline scripts the page carries`]: [
    {
      kind: "assert_operator",
      value: null,
      as: "assert_equal",
      reason: `integration/content_security_policy_test.rb:25 counts the importmap's two inline scripts; Vite's tags are all external, so the port asserts script-src carries exactly the page's inline hashes. ${VITE}`,
    },
    propshaft(23, "www.example.com/assets/"),
  ],
  [`${CSP}scripts are limited to the asset directory under a relative root`]: [
    propshaft(91, "www.example.com/chat/assets/"),
  ],
  [`${CSP}scripts may load from a configured asset host, however it's written`]: [
    {
      kind: "assert_includes",
      value: "s:'sha256-'",
      as: null,
      reason: `integration/content_security_policy_test.rb:54 asserts the hash of the inline importmap script, which the port does not render. ${VITE}`,
    },
  ],
  [`${CSP}the sign-in page is limited to the asset directory too`]: [
    propshaft(77, "www.example.com/assets/"),
  ],
  [`${CSP}this origin's sources keep a non-default port and take the page's scheme`]: [
    propshaft(102, "www.example.com:8443/assets/"),
  ],
  "chat:system/message_id_spoofing_test.rb › MessageIdSpoofingTest › a reused client_message_id cannot hijack the victim message":
    [
      {
        kind: "assert_selector",
        value: "s:.message[data-message-id]",
        as: "assert_equal",
        reason:
          'system/message_id_spoofing_test.rb:71 passes `count:` — no finder or matcher DSL is ported, so the port polls the count and asserts it equals `room.messages.count` (packages/actionpack/CLAUDE.md, "System testing runs on Vitest")',
      },
    ],
};
