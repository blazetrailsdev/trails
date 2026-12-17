import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

const unexpectedObject = (file: string, line: number): AssertionReceipt[] => [
  {
    kind: "assert_equal",
    value: "s:Could not find or build blob: expected attachable, got :foo",
    as: "assert_match",
    reason: `${file}:${line} \`got :foo\` — a Ruby Symbol is a JS string (CLAUDE.md, "A Ruby Symbol is a JS string, never a JS \`Symbol\`"), and a string attachable takes \`find_or_build_blob\`'s signed-id arm, so the port reaches the unexpected-object arm with a JS \`Symbol\`, whose inspect has no \`:foo\` spelling; the port matches the message prefix`,
  },
];

export const activestorage: Record<string, AssertionReceipt[]> = {
  "activestorage:models/attached/many_test.rb › ActiveStorage::ManyAttachedTest › creating a record with an unexpected object attached":
    unexpectedObject("models/attached/many_test.rb", 514),
  "activestorage:models/attached/one_test.rb › ActiveStorage::OneAttachedTest › creating a record with an unexpected object attached":
    unexpectedObject("models/attached/one_test.rb", 502),
  "activestorage:models/filename_test.rb › ActiveStorage::FilenameTest › String equality": [
    {
      kind: "assert_operator",
      value: "s:foo-bar.pdf",
      as: "assert_equal",
      reason:
        'models/filename_test.rb:82 — a Ruby String is a JS string primitive (docs/porting/strings.md, "Ruby Strings are JS string primitives"), which answers no `===` method for `assert_operator` to send; the port spells `String#===` directly as `rbEqq`, an equality (docs/porting/dispatch.md, "A dispatch by name is spelled directly")',
    },
    {
      kind: "assert_pattern",
      value: null,
      as: null,
      reason:
        'models/filename_test.rb:84 — Ruby pattern matching has no port (docs/porting/out-of-scope.md, "Ruby pattern matching has no port")',
    },
  ],
};
