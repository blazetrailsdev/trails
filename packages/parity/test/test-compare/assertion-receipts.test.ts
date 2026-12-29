import { describe, expect, it } from "vitest";
import { testPathsManifest } from "../../lib/vendored.js";
import {
  ASSERTION_RECEIPTS,
  ASSERTION_RECEIPTS_BY_PACKAGE,
  applyAssertionReceipts,
  assertionReceiptKey,
  unconsumedAssertionReceipts,
  type AssertionReceipt,
  ledgeredReceipts,
} from "../../lib/test-compare/assertion-receipts.js";

const tc = {
  description: "overloaded properties save",
  ancestors: ["CustomPropertiesTest"],
  assertionCount: 4,
  assertionKinds: ["assert_equal", "assert_kind_of", "assert_equal", "assert_kind_of"],
  assertionValues: ["n:2", null, "n:2.0", null],
};

const receipts: Record<string, AssertionReceipt[]> = {
  "activerecord:attributes_test.rb › CustomPropertiesTest › overloaded properties save": [
    { kind: "assert_kind_of", value: null, as: "assert_equal", reason: "Integer" },
    { kind: "assert_kind_of", value: null, as: null, reason: "Float" },
  ],
};

describe("applyAssertionReceipts", () => {
  it("re-scores one assertion and drops another, keeping values in lockstep", () => {
    const consumed = new Set<string>();
    const out = applyAssertionReceipts(
      "activerecord",
      "attributes_test.rb",
      tc,
      receipts,
      consumed,
    );
    expect(out.assertionCount).toBe(3);
    expect(out.assertionKinds).toEqual(["assert_equal", "assert_equal", "assert_equal"]);
    expect(out.assertionValues).toEqual(["n:2", null, "n:2.0"]);
    expect(unconsumedAssertionReceipts(consumed, receipts)).toEqual([]);
  });

  it("matches on the expected value, so a literal-valued assertion is never consumed", () => {
    const only = { ...tc, assertionKinds: ["assert_equal"], assertionValues: ["n:2"] };
    const rows = {
      [assertionReceiptKey("activerecord", "attributes_test.rb", only)]: [
        { kind: "assert_equal", value: null, as: null, reason: "" },
      ],
    };
    const consumed = new Set<string>();
    const out = applyAssertionReceipts("activerecord", "attributes_test.rb", only, rows, consumed);
    expect(out.assertionKinds).toEqual(["assert_equal"]);
    expect(unconsumedAssertionReceipts(consumed, rows)).toHaveLength(1);
  });

  it("matches a Ruby Symbol by the `s:` spelling a receipt gives it", () => {
    const only = { ...tc, assertionKinds: ["respond_to"], assertionValues: ["y:dup"] };
    const rows = {
      [assertionReceiptKey("msgpack", "packer_spec.rb", only)]: [
        { kind: "respond_to", value: "s:dup", as: "assert_equal", reason: "" },
      ],
    };
    const out = applyAssertionReceipts("msgpack", "packer_spec.rb", only, rows);
    expect(out.assertionKinds).toEqual(["assert_equal"]);
  });

  it("leaves a test with no receipt untouched", () => {
    expect(applyAssertionReceipts("activerecord", "other_test.rb", tc, receipts)).toBe(tc);
  });

  it("gives every committed receipt a reason", () => {
    for (const rows of Object.values(ASSERTION_RECEIPTS)) {
      for (const row of rows) expect(row.reason.length).toBeGreaterThan(0);
    }
  });

  it("keys each record by the test-compare package its export is named for", () => {
    const compared = testPathsManifest();
    const keys = Object.keys(ASSERTION_RECEIPTS_BY_PACKAGE);
    expect(keys).toEqual(expect.arrayContaining(["chat", "did-you-mean", "rails-dom-testing"]));
    for (const pkg of keys) expect(compared).toHaveProperty([pkg]);
  });

  it("keeps each package file's keys sorted", () => {
    for (const record of Object.values(ASSERTION_RECEIPTS_BY_PACKAGE)) {
      const keys = Object.keys(record);
      expect(keys).toEqual([...keys].sort());
    }
  });

  it("files each key under its package prefix", () => {
    for (const [pkg, record] of Object.entries(ASSERTION_RECEIPTS_BY_PACKAGE)) {
      for (const key of Object.keys(record)) expect(key.slice(0, key.indexOf(":"))).toBe(pkg);
    }
  });
});

describe("ledgeredReceipts", () => {
  const receipts = {
    "arel:nodes_test.rb › Nodes › Equality › should handle nil": [
      { kind: "assert_equal", reason: "r" },
      { kind: "assert_nil", reason: "r" },
    ],
    "arel:nodes_test.rb › Nodes › kept": [{ kind: "assert_equal", reason: "r" }],
  } as unknown as Parameters<typeof ledgeredReceipts>[1];
  const row = { package: "arel", rubyFile: "nodes_test.rb" };

  it("holds every receipt of a ledgered test", () => {
    const keys = ledgeredReceipts(
      [{ ...row, path: "Nodes > Equality > should handle nil" }],
      receipts,
    );
    expect(keys).toEqual([
      "arel:nodes_test.rb › Nodes › Equality › should handle nil#0",
      "arel:nodes_test.rb › Nodes › Equality › should handle nil#1",
    ]);
  });

  it("holds a moved test's receipts under the path it left", () => {
    const moved = {
      ...row,
      path: "Nodes > Equality > should handle nil",
      toPath: "Tree > Nodes > Equality > should handle nil",
    };
    expect(ledgeredReceipts([moved], receipts)).toHaveLength(2);
    expect(ledgeredReceipts([{ ...row, path: "Nodes > other" }], receipts)).toEqual([]);
  });
});
