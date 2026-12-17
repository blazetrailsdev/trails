import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

const asyncRespondTo = (line: number, kind: string, as: string): AssertionReceipt => ({
  kind,
  value: null,
  as,
  reason: `test_connection_pool.rb:${line} \`${kind}\` — Wrapper#respond_to? checks the name out through the pool, and a checkout is async (docs/porting/promises.md, "Every promise has an owner"), so the port awaits the answer and asserts its truthiness`,
});

const ractor = (line: number, kind: string): AssertionReceipt => ({
  kind,
  value: null,
  as: null,
  reason: `test_connection_pool.rb:${line} \`${kind}\` — JS has no Ractor, so there is no value copied across a Ractor boundary to compare`,
});

export const connectionPool: Record<string, AssertionReceipt[]> = {
  "connection-pool:test_connection_pool.rb › TestConnectionPool › ractors pool usage": [
    ractor(833, "assert_equal"),
    ractor(834, "refute_equal"),
  ],
  "connection-pool:test_connection_pool.rb › TestConnectionPool › wrapper respond to eh": [
    asyncRespondTo(698, "assert_respond_to", "assert"),
    asyncRespondTo(699, "refute_respond_to", "refute"),
  ],
};
