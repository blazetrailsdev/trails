/**
 * What parseBumpReport answers for loofah-v2.24.0-v2.25.3.2026-11-23.json, copied
 * from vendor/loofah/bump-ledger/reports/: every field the sync writes but each
 * gate's free-text summaries, read against the report.
 */
export default {
  version: 1,
  method: "dry-run",
  date: "2026-11-23",
  source: "loofah",
  from: {
    ref: "v2.24.0",
    sha: "85990602c6fdb40489138e80080ca508200c7137",
  },
  to: {
    ref: "v2.25.3",
    sha: "bbe007e52e8aeaa520b3e515235d467f5b1416e6",
  },
  trailsCommit: "c3678de38b6a56bd3fd062a276e6fe9185f89333",
  packages: [
    {
      package: "loofah",
      filesChanged: 4,
      linesAdded: 224,
      linesRemoved: 71,
      pinsDrift: 5,
      pinsStale: 0,
      rubyFiles: 1,
      unpinnedChanged: 0,
      methodsBefore: "23/77",
      methodsAfter: "23/83",
      testsBefore: 185,
      testsAfter: 274,
      testsAdded: 102,
      testsRemoved: 13,
      testsChanged: 0,
      testsMoved: 0,
    },
  ],
  seed: [
    {
      package: "loofah",
      kind: "drift",
      rows: 5,
    },
  ],
  gates: [
    {
      gate: "API comparison",
      active: "green",
      candidate: "green",
      ledgered: null,
    },
    {
      gate: "API comparison (privates)",
      active: "green",
      candidate: "green",
      ledgered: null,
    },
    {
      gate: "Extra-surface tag gates",
      active: "green",
      candidate: "green",
      ledgered: null,
    },
    {
      gate: "Body-pins gate",
      active: "green",
      candidate: "red",
      ledgered: "green",
    },
    {
      gate: "API comparison (calls)",
      active: "green",
      candidate: "green",
      ledgered: null,
    },
    {
      gate: "Call-mismatches ratchet",
      active: "green",
      candidate: "green",
      ledgered: "green",
    },
    {
      gate: "Call-argument ratchet",
      active: "green",
      candidate: "green",
      ledgered: "green",
    },
    {
      gate: "Receipt audit (activerecord)",
      active: "green",
      candidate: "green",
      ledgered: "green",
    },
    {
      gate: "Receipt audit (activemodel)",
      active: "green",
      candidate: "green",
      ledgered: "green",
    },
    {
      gate: "Ruby-compat call ratchet",
      active: "green",
      candidate: "green",
      ledgered: "green",
    },
    {
      gate: "Arm-parity report",
      active: "green",
      candidate: "green",
      ledgered: null,
    },
    {
      gate: "Missing-throw arm ratchet",
      active: "green",
      candidate: "green",
      ledgered: "green",
    },
    {
      gate: "Extra-surface ratchet",
      active: "green",
      candidate: "green",
      ledgered: "green",
    },
    {
      gate: "Parameter-name ratchet",
      active: "green",
      candidate: "green",
      ledgered: "green",
    },
    {
      gate: "Block-parameter ratchet",
      active: "green",
      candidate: "green",
      ledgered: "green",
    },
    {
      gate: "Predicate-kind ratchet",
      active: "green",
      candidate: "green",
      ledgered: null,
    },
    {
      gate: "Inlined-from staleness gate",
      active: "green",
      candidate: "green",
      ledgered: null,
    },
    {
      gate: "Class-path table gate",
      active: "green",
      candidate: "green",
      ledgered: null,
    },
    {
      gate: "Ambiguous-parent ratchet",
      active: "green",
      candidate: "green",
      ledgered: null,
    },
    {
      gate: "Deprecation manifest up to date",
      active: "green",
      candidate: "green",
      ledgered: null,
    },
    {
      gate: "Dependency lint",
      active: "green",
      candidate: "green",
      ledgered: null,
    },
    {
      gate: "Test comparison (TS extract)",
      active: "green",
      candidate: "green",
      ledgered: null,
    },
    {
      gate: "Test comparison",
      active: "green",
      candidate: "green",
      ledgered: "green",
    },
    {
      gate: "Assertion-mismatch ratchet",
      active: "green",
      candidate: "green",
      ledgered: "green",
    },
    {
      gate: "AR-closure test manifest guard",
      active: "green",
      candidate: "green",
      ledgered: null,
    },
  ],
};
