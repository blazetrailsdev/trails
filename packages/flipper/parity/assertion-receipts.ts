import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

const asyncState = (line: number, value: string): AssertionReceipt => ({
  kind: "expect_to_include",
  value: `s:${value}`,
  as: null,
  reason: `flipper/feature_spec.rb:${line} \`include('${value}')\` — \`Feature#inspect\` reads the state from the adapter; that read is a promise here and \`inspect\` returns a string, so the text cannot hold it (packages/flipper/CLAUDE.md, "\`Feature#inspect\` leaves out the state")`,
});

const subclass = (line: number, name: string): AssertionReceipt => ({
  kind: "assert_operator",
  value: null,
  as: "assert",
  reason: `test/adapters/active_record_test.rb:${line} \`assert_operator ${name}, :<, Flipper::Adapters::ActiveRecord::Model\` — a JS class answers no \`<\` operator, so \`Module#<\` is \`rbClassInheritedP\` and the port asserts its result is truthy`,
});

export const flipper: Record<string, AssertionReceipt[]> = {
  "flipper:../test/adapters/active_record_test.rb › ActiveRecordTest › table prefix uses internal model subclasses":
    [subclass(73, "feature_class"), subclass(74, "gate_class")],
  "flipper:flipper/feature_spec.rb › #inspect › returns easy to read string representation": [
    asyncState(279, "state=:off"),
    asyncState(280, "enabled_gate_names=[]"),
    asyncState(285, "state=:on"),
    asyncState(286, "enabled_gate_names=[:boolean]"),
  ],
};
