import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

const asyncState = (line: number, value: string): AssertionReceipt => ({
  kind: "expect_to_include",
  value: `s:${value}`,
  as: null,
  reason: `flipper/feature_spec.rb:${line} \`include('${value}')\` — \`Feature#inspect\` reads the state from the adapter; that read is a promise here and \`inspect\` returns a string, so the text cannot hold it (packages/flipper/CLAUDE.md, "\`Feature#inspect\` leaves out the state")`,
});

export const flipper: Record<string, AssertionReceipt[]> = {
  "flipper:flipper/feature_spec.rb › #inspect › returns easy to read string representation": [
    asyncState(279, "state=:off"),
    asyncState(280, "enabled_gate_names=[]"),
    asyncState(285, "state=:on"),
    asyncState(286, "enabled_gate_names=[:boolean]"),
  ],
};
