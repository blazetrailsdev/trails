import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

const respondToNew = (at: string): AssertionReceipt => ({
  kind: "expect_to_respond_to",
  value: "s:new",
  as: "expect_not_to_respond_to",
  reason: `${at} \`respond_to(:new)\` — \`new\` is an operator in JS, not a method of the class, so the class answers no such name and the port asserts that no \`new\` scope was defined over it`,
});

export const aasm: Record<string, AssertionReceipt[]> = {
  "aasm:unit/persistence/active_record_persistence_multiple_spec.rb › named scopes with the new DSL › Already respond_to? the scope name › should not add a scope":
    [respondToNew("active_record_persistence_multiple_spec.rb:300")],
  "aasm:unit/persistence/active_record_persistence_spec.rb › named scopes with the new DSL › Already respond_to? the scope name › should not add a scope":
    [respondToNew("active_record_persistence_spec.rb:318")],
};
