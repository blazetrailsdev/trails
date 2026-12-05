import { describe, it, expect, beforeEach, afterEach } from "vitest";
import parityConfig from "../../../../parity.config.js";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import {
  findDuplicateKeys,
  keyOf,
  type ExcludeEntry,
} from "../../lib/api-compare/call-mismatch-baseline.js";
import {
  excessByPath,
  loadMarks,
  partitionSlack,
  renderAutoTightened,
  renderSlack,
  slackByPath,
  tightenCommand,
  tightenMarks,
  unreviewedCounts,
  writeMarks,
  REBASE_NOTE,
  type MarkSet,
} from "../../lib/api-compare/unreviewed-ratchet.js";
import {
  DEFAULT_REASON,
  bucketFor,
  indexTsMembers,
  BASELINE_DIRS,
  MARK_DIRS,
  loadBaseline,
  loadForeignRows,
  loadSplitBaseline,
  parseTop,
  relPathFor,
  renderReport,
  unreviewedCount,
  writeSplitBaseline,
  renderStaleTags,
  applyReason,
  findCategory,
  matchesCategory,
  parseSetReason,
  parseTighten,
  shardsFromDiffPaths,
  REASON_CATEGORIES,
  type ReasonCategory,
} from "../../lib/api-compare/lint-call-mismatches.js";
import { findNonCanonicalBaselines } from "../../lib/api-compare/baseline-json.js";
import type { ApiManifest, ClassInfo, MethodInfo } from "@blazetrails/parity/types";

const entry = (
  pkg: string,
  tsFile: string,
  rubyName: string,
  call: string,
  reason = "r",
): ExcludeEntry => ({ package: pkg, tsFile, rubyName, call, reason });

describe("relPathFor", () => {
  it("mirrors the source tree, mapping .ts→.json", () => {
    expect(relPathFor(entry("activerecord", "model.ts", "save", "run"))).toBe(
      path.join("activerecord", "model.json"),
    );
    expect(
      relPathFor(
        entry("activerecord", "connection-adapters/sqlite3/database-statements.ts", "q", "p"),
      ),
    ).toBe(path.join("activerecord", "connection-adapters/sqlite3/database-statements.json"));
  });

  it("replaces only the final .ts (compound extensions kept intact)", () => {
    expect(relPathFor(entry("arel", "nodes/foo.d.ts", "x", "y"))).toBe(
      path.join("arel", "nodes/foo.d.json"),
    );
  });

  it("throws on a tsFile that would not round-trip through the .json glob", () => {
    // A non-.ts path would be written but skipped on reload → silent data loss.
    expect(() => relPathFor(entry("arel", "weird.rb", "x", "y"))).toThrow(/does not end in/);
  });
});

describe("split baseline across package register directories", () => {
  let root: string;
  let dirs: string[];
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "baseline-dirs-"));
    dirs = ["actionpack", "activerecord"].map((w) =>
      path.join(root, "packages", w, "parity", "call-mismatches-exclude"),
    );
  });
  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("writes each shard under its package's workspace and reads them back", async () => {
    const entries = [
      entry("actiondispatch", "http/param-builder.ts", "from", "new"),
      entry("activerecord-test-support", "connection.ts", "connect", "establish"),
      entry("activerecord", "model.ts", "save", "run"),
    ];
    await writeSplitBaseline(entries, dirs, root, parityConfig);
    const [actionpack, activerecord] = dirs;
    await fs.access(path.join(actionpack, "actiondispatch/http/param-builder.json"));
    await fs.access(path.join(activerecord, "activerecord-test-support/connection.json"));
    await fs.access(path.join(activerecord, "activerecord/model.json"));
    expect(new Set((await loadSplitBaseline(dirs, root, parityConfig)).map(keyOf))).toEqual(
      new Set(entries.map(keyOf)),
    );
  });

  it("deletes a converged shard in another directory and prunes its parents", async () => {
    await writeSplitBaseline(
      [
        entry("actiondispatch", "http/param-builder.ts", "from", "new"),
        entry("activerecord", "model.ts", "save", "run"),
      ],
      dirs,
      root,
      parityConfig,
    );
    await writeSplitBaseline(
      [entry("activerecord", "model.ts", "save", "run")],
      dirs,
      root,
      parityConfig,
    );
    expect(await fs.readdir(dirs[0])).toEqual([]);
    expect(await loadSplitBaseline(dirs, root, parityConfig)).toEqual([
      entry("activerecord", "model.ts", "save", "run"),
    ]);
  });

  it("refuses a shard outside its package's directory", async () => {
    await writeSplitBaseline(
      [entry("activerecord", "model.ts", "save", "run")],
      [dirs[0]],
      root,
      parityConfig,
    );
    await expect(loadSplitBaseline(dirs, root, parityConfig)).rejects.toThrow(
      /outside its package's register/,
    );
  });
});

describe("split baseline round-trip", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "baseline-"));
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  const listFiles = async (): Promise<string[]> => {
    const out: string[] = [];
    const walk = async (d: string): Promise<void> => {
      for (const e of await fs.readdir(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) await walk(p);
        else out.push(path.relative(dir, p));
      }
    };
    await walk(dir);
    return out.sort();
  };

  it("write then load is entry-identical regardless of source-file spread", async () => {
    const entries = [
      entry("activerecord", "relation.ts", "where", "build"),
      entry("activerecord", "relation.ts", "where", "spawn"),
      entry("activerecord", "model.ts", "save", "run"),
      entry("arel", "visitors/to-sql.ts", "visit", "accept"),
    ];
    await writeSplitBaseline(entries, [dir]);
    const loaded = await loadSplitBaseline([dir]);
    expect(new Set(loaded.map(keyOf))).toEqual(new Set(entries.map(keyOf)));
    expect(findDuplicateKeys(loaded)).toEqual([]);
  });

  it("groups every entry of one source into that source's single file, sorted", async () => {
    await writeSplitBaseline(
      [
        entry("activerecord", "relation.ts", "where", "spawn"),
        entry("activerecord", "relation.ts", "where", "build"),
        entry("activerecord", "model.ts", "save", "run"),
      ],
      [dir],
    );
    expect(await listFiles()).toEqual([
      path.join("activerecord", "model.json"),
      path.join("activerecord", "relation.json"),
    ]);
    const relation = JSON.parse(
      await fs.readFile(path.join(dir, "activerecord", "relation.json"), "utf-8"),
    ) as ExcludeEntry[];
    expect(relation.map(keyOf)).toEqual([...relation].map(keyOf).sort());
  });

  it("deletes a converged source file (never leaves []) and prunes its empty dirs", async () => {
    await writeSplitBaseline(
      [
        entry("activerecord", "model.ts", "save", "run"),
        entry("activerecord", "connection-adapters/sqlite3/database-statements.ts", "q", "p"),
      ],
      [dir],
    );
    // model.ts still flags; the deep sqlite3 source fully converges.
    await writeSplitBaseline([entry("activerecord", "model.ts", "save", "run")], [dir]);

    expect(await listFiles()).toEqual([path.join("activerecord", "model.json")]);
    // The now-empty connection-adapters/sqlite3 dir chain is pruned, not left behind.
    await expect(
      fs.readdir(path.join(dir, "activerecord", "connection-adapters")),
    ).rejects.toThrow();
  });

  it("creates a brand-new file for a newly-flagged source", async () => {
    await writeSplitBaseline([entry("activerecord", "model.ts", "save", "run")], [dir]);
    await writeSplitBaseline(
      [
        entry("activerecord", "model.ts", "save", "run"),
        entry("arel", "visitors/to-sql.ts", "visit", "accept"),
      ],
      [dir],
    );
    expect(await listFiles()).toContain(path.join("arel", "visitors/to-sql.json"));
  });

  it("emptying the whole baseline leaves a clean directory (no stray files)", async () => {
    await writeSplitBaseline([entry("activerecord", "model.ts", "save", "run")], [dir]);
    await writeSplitBaseline([], [dir]);
    expect(await listFiles()).toEqual([]);
    expect(await loadSplitBaseline([dir])).toEqual([]);
  });
});

describe("loadSplitBaseline on a missing directory", () => {
  it("returns an empty baseline rather than throwing", async () => {
    const missing = path.join(os.tmpdir(), "baseline-does-not-exist-xyz");
    expect(await loadSplitBaseline([missing])).toEqual([]);
  });
});

describe("emission order", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "baseline-order-"));
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  const read = async (rel: string) => JSON.parse(await fs.readFile(path.join(dir, rel), "utf-8"));

  // Punctuation-differing keys are where ICU collation and code-unit order part
  // ways; `permit!` must precede `permit_any_in_array` because "!" < "_".
  it("sorts by code units, not locale collation", async () => {
    await writeSplitBaseline(
      [
        entry("actioncontroller", "metal/strong-parameters.ts", "permit_any_in_array", "each"),
        entry("actioncontroller", "metal/strong-parameters.ts", "permit!", "wrap"),
      ],
      [dir],
    );
    const written = await read(path.join("actioncontroller", "metal/strong-parameters.json"));
    expect(written.map((e: ExcludeEntry) => e.rubyName)).toEqual([
      "permit!",
      "permit_any_in_array",
    ]);
  });

  it("emits byte-identical files whatever order the entries arrive in", async () => {
    const entries = [
      entry("activerecord", "relation.ts", "where", "first"),
      entry("activerecord", "relation.ts", "_substitute_values", "build_bind_attribute"),
      entry("activerecord", "relation.ts", "empty?", "loaded?"),
    ];
    await writeSplitBaseline(entries, [dir]);
    const first = await fs.readFile(path.join(dir, "activerecord", "relation.json"), "utf-8");
    await writeSplitBaseline([...entries].reverse(), [dir]);
    const second = await fs.readFile(path.join(dir, "activerecord", "relation.json"), "utf-8");
    expect(second).toBe(first);
  });
});

describe("cause buckets", () => {
  const method = (name: string, params: number, extra: Partial<MethodInfo> = {}): MethodInfo => ({
    name,
    visibility: "public",
    params: Array.from({ length: params }, (_, i) => ({ name: `a${i}`, kind: "required" })),
    ...extra,
  });

  const container = (file: string, methods: MethodInfo[]): ClassInfo => ({
    name: "C",
    file,
    includes: [],
    extends: [],
    instanceMethods: methods,
    classMethods: [],
  });

  const manifest = (classes: Record<string, ClassInfo>): ApiManifest => ({
    source: "typescript",
    generatedAt: "now",
    packages: { activerecord: { classes, modules: {} } },
  });

  it("buckets a same-file candidate that takes arguments", () => {
    const index = indexTsMembers(
      manifest({ "relation.ts:Relation": container("relation.ts", [method("buildArel", 1)]) }),
    );
    expect(bucketFor(entry("activerecord", "relation.ts", "to_sql", "build_arel"), index)).toBe(
      "same-file candidate takes args",
    );
  });

  it("buckets a same-file zero-arg member separately", () => {
    const index = indexTsMembers(
      manifest({ "relation.ts:Relation": container("relation.ts", [method("buildArel", 0)]) }),
    );
    expect(bucketFor(entry("activerecord", "relation.ts", "to_sql", "build_arel"), index)).toBe(
      "same-file zero-arg member",
    );
  });

  it("buckets a candidate declared in another file of the package", () => {
    const index = indexTsMembers(
      manifest({ "model.ts:Model": container("model.ts", [method("buildArel", 1)]) }),
    );
    expect(bucketFor(entry("activerecord", "relation.ts", "to_sql", "build_arel"), index)).toBe(
      "candidate elsewhere in package",
    );
  });

  it("buckets a call with no TS counterpart anywhere in the package", () => {
    const index = indexTsMembers(
      manifest({ "relation.ts:Relation": container("relation.ts", [method("toSql", 0)]) }),
    );
    expect(bucketFor(entry("activerecord", "relation.ts", "to_sql", "build_arel"), index)).toBe(
      "candidate not in package",
    );
  });

  it("matches predicate calls through their convention candidates", () => {
    const index = indexTsMembers(
      manifest({ "relation.ts:Relation": container("relation.ts", [method("isLoaded", 0)]) }),
    );
    expect(bucketFor(entry("activerecord", "relation.ts", "to_sql", "loaded?"), index)).toBe(
      "same-file zero-arg member",
    );
  });

  it("attributes a mixin member to its declaring file, not the pseudo-module's", () => {
    const index = indexTsMembers(
      manifest({
        "relation.ts:mixin": container("relation.ts", [
          method("buildArel", 1, { declaredIn: "model.ts" }),
        ]),
      }),
    );
    expect(bucketFor(entry("activerecord", "relation.ts", "to_sql", "build_arel"), index)).toBe(
      "candidate elsewhere in package",
    );
  });

  it("buckets a package the manifest does not cover at all", () => {
    expect(
      bucketFor(entry("arel", "nodes/node.ts", "to_sql", "visit"), indexTsMembers(manifest({}))),
    ).toBe("candidate not in package");
  });
});

describe("unreviewedCount", () => {
  it("counts only entries still carrying the seeded default reason", () => {
    const seeded = { ...entry("activerecord", "relation.ts", "a", "b"), reason: DEFAULT_REASON };
    expect(
      unreviewedCount([seeded, entry("activerecord", "relation.ts", "c", "d", "reviewed")]),
    ).toBe(1);
  });
});

describe("renderReport", () => {
  const entries = [
    { ...entry("activerecord", "relation.ts", "a", "b"), reason: DEFAULT_REASON },
    entry("activerecord", "relation.ts", "c", "d", "reviewed"),
    entry("arel", "nodes/node.ts", "e", "f", "reviewed"),
  ];

  it("reports totals by package, file, call name, and unreviewed count", () => {
    const out = renderReport(entries, undefined, 20);
    expect(out).toContain("3 entr(ies) across 2 file(s)");
    expect(out).toContain("unreviewed (reason still the seeded default): 1 of 3");
    expect(out).toMatch(/activerecord\s+2/);
    expect(out).toMatch(/activerecord\/relation\.ts\s+2/);
    expect(out).toContain("By cause bucket: SKIPPED");
  });

  it("shows the unreviewed high-water mark when one is supplied", () => {
    expect(renderReport(entries, undefined, 20, 2)).toContain(
      "unreviewed (reason still the seeded default): 1 of 3 — high-water mark 2",
    );
  });

  it("truncates the per-file listing to the requested top N", () => {
    const out = renderReport(entries, undefined, 1);
    expect(out).toContain("By file (top 1 of 2)");
    expect(out).not.toContain("nodes/node.ts");
  });
});

describe("parseTop", () => {
  it("falls back when --top is absent and parses a positive integer", () => {
    expect(parseTop([], 20)).toBe(20);
    expect(parseTop(["--report", "--top=5"], 20)).toBe(5);
  });

  it("rejects a non-positive or non-integer --top instead of silently defaulting", () => {
    expect(() => parseTop(["--top=x"], 20)).toThrow(/positive integer/);
    expect(() => parseTop(["--top=0"], 20)).toThrow(/positive integer/);
    expect(() => parseTop(["--top=2.5"], 20)).toThrow(/positive integer/);
  });
});

describe("renderStaleTags", () => {
  it("returns null when no tag is stale", () => {
    expect(renderStaleTags([])).toBeNull();
  });

  it("lists each stale tag with its package, file, method and call", () => {
    const out = renderStaleTags([
      { package: "activerecord", tsFile: "relation.ts", tsName: "load", call: "synchronize" },
    ])!;
    expect(out).toContain("1 STALE @missingRailsCall tag(s)");
    expect(out).toContain("  - activerecord  relation.ts  load  synchronize");
  });
});

// The two committed trees are keyed identically by construction (both go
// through `relPathFor`), which is the whole point of sharding the mark: a PR
// that reviews reasons in one source rewrites one small file that no sibling PR
// touches. Pins that the shards stay in step with the baseline they measure.
describe("the committed per-file unreviewed marks", () => {
  const MARK_DIR_REL = "packages/<pkg>/parity/call-mismatches-unreviewed";
  const load = async () => ({
    counts: unreviewedCounts(await loadSplitBaseline(BASELINE_DIRS), DEFAULT_REASON, relPathFor),
    marks: await loadMarks(MARK_DIRS),
  });

  it("sit at or below their own source file's seeded-reason count", async () => {
    const { counts, marks } = await load();
    expect(excessByPath(counts, marks)).toEqual([]);
  });

  // The slack arm of the gate, run without needing a compare artifact. The
  // assertion message carries `renderSlack`'s remedy verbatim: this test is the
  // `Unit Tests` half of a stale mark, and a bare "expected [...] to equal []"
  // on a two-line diff reads as an unrelated flake (RFC 0106).
  it("are tight — no shard claims more unreviewed rows than the baseline carries", async () => {
    const { counts, marks } = await load();
    const slack = slackByPath(counts, marks);
    expect(slack, slack.length === 0 ? "" : renderSlack(slack, MARK_DIR_REL)).toEqual([]);
  });

  it("key every shard to a source the baseline still has entries for", async () => {
    const { counts, marks } = await load();
    expect([...marks.keys()].filter((rel) => !counts.has(rel))).toEqual([]);
  });
});

// The rebase case (RFC 0106): a branch deletes an exclude row and tightens, so
// its mark is LOWER than main's. `main` then advances over the same shard and
// the rebase takes main's copy with no conflict — the row deletion still
// stands, so the shard is stale again on a diff that never touched it. The
// remedy stays manual (the STALE report is also the signal that a row retired),
// so what is pinned here is that both jobs name it.
describe("a rebase that restores a higher mark", () => {
  const SHARD = "activerecord/associations/has-one-association.json";
  // Post-rebase: the branch's 8 -> 7 tighten is gone, the deletion is not.
  const counts: MarkSet = new Map([[SHARD, 7]]);
  const marks: MarkSet = new Map([[SHARD, 8]]);

  it("is reported as a stale high-water mark", () => {
    expect(slackByPath(counts, marks)).toEqual([{ file: SHARD, count: 7, mark: 8 }]);
  });

  it("names the exact tighten command and the rebase cause in the report", () => {
    const out = renderSlack(slackByPath(counts, marks), "packages/parity/lib/api-compare/x");
    expect(out).toContain(`pnpm parity:api:calls:tighten ${SHARD}`);
    expect(out).toContain(REBASE_NOTE);
  });

  it("lists every stale shard in one command", () => {
    const two = slackByPath(
      new Map([["a.json", 0]]),
      new Map([
        ["a.json", 1],
        [SHARD, 2],
      ]),
    );
    expect(tightenCommand(two)).toBe(`  pnpm parity:api:calls:tighten ${SHARD} a.json`);
  });

  it("tightens back to the branch's own count, and never raises a mark", () => {
    expect(tightenMarks(counts, marks)).toEqual(new Map([[SHARD, 7]]));
    // The reverse direction — a count above its mark — is the excess arm's job.
    expect(tightenMarks(new Map([[SHARD, 9]]), marks)).toEqual(marks);
  });

  it('deletes a shard that reached 0 rather than writing {"max": 0}', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "marks-"));
    try {
      await fs.mkdir(path.dirname(path.join(dir, SHARD)), { recursive: true });
      await fs.writeFile(path.join(dir, SHARD), '{\n  "max": 8\n}\n');
      await writeMarks([dir], tightenMarks(new Map([[SHARD, 0]]), marks));
      expect(await loadMarks([dir])).toEqual(new Map());
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

// The auto arm (RFC 0106): the manual `--tighten` re-run costs a CI round on
// this RFC's long-lived, mark-lowering PRs, so a shard the branch's own diff
// already rewrites tightens itself. Every OTHER stale shard still fails — the
// STALE report is the signal that a row retired, and a rebase that restored
// someone else's higher mark must not be swallowed.
describe("auto-tightening the shards a branch's own diff modifies", () => {
  const MINE = "activerecord/associations/has-one-association.json";
  const THEIRS = "activerecord/insert-all.json";
  const slack = slackByPath(
    new Map([
      [MINE, 7],
      [THEIRS, 3],
    ]),
    new Map([
      [MINE, 8],
      [THEIRS, 4],
    ]),
  );

  it("auto-tightens a stale shard the diff touches and blocks one it does not", () => {
    const { auto, blocked } = partitionSlack(slack, new Set([MINE]));
    expect(auto.map((d) => d.file)).toEqual([MINE]);
    expect(blocked.map((d) => d.file)).toEqual([THEIRS]);
  });

  it("blocks every shard when the diff touches none of them", () => {
    const { auto, blocked } = partitionSlack(slack, new Set());
    expect(auto).toEqual([]);
    expect(blocked.map((d) => d.file).sort()).toEqual([MINE, THEIRS].sort());
  });

  it("reaches the shard through the EXCLUDE tree a converged row is deleted from", () => {
    expect(
      shardsFromDiffPaths([
        `packages/activerecord/parity/call-mismatches-exclude/${MINE}`,
        `packages/activerecord/parity/call-mismatches-unreviewed/${THEIRS}`,
        "packages/activerecord/lib/base.ts",
        "packages/parity/lib/api-compare/lint-call-mismatches.ts",
      ]),
    ).toEqual(new Set([MINE, THEIRS]));
  });

  it("names the rewritten shards and tells the author to commit them", () => {
    const { auto } = partitionSlack(slack, new Set([MINE]));
    const out = renderAutoTightened(auto, "packages/parity/lib/api-compare/x");
    expect(out).toContain(`${MINE}  mark 8 -> 7`);
    expect(out).toContain("COMMIT");
  });

  it("only ever shrinks: the auto arm routes through tightenMarks", () => {
    const marks = new Map([[MINE, 8]]);
    expect(tightenMarks(new Map([[MINE, 9]]), marks, [MINE])).toEqual(marks);
    expect(tightenMarks(new Map([[MINE, 7]]), marks, [MINE])).toEqual(new Map([[MINE, 7]]));
  });
});

describe("committed baseline", () => {
  it("is well-formed: no duplicate keys, every entry has a package and reason", async () => {
    const committed = await loadBaseline();
    expect(findDuplicateKeys(committed)).toEqual([]);
    for (const e of committed) {
      expect(e.package.trim().length).toBeGreaterThan(0);
      expect(e.reason.trim().length).toBeGreaterThan(0);
    }
  });
});

// --set-reason: the bulk-clearance mode (RFC 0092). What is pinned is the
// predicate, the guard that keeps a reviewed reason from being flattened into a
// class reason, and the serialization round-trip — including an em-dash, since
// an escaped one is exactly what reds the canonical-form gate.
describe("--set-reason categories", () => {
  const cat: ReasonCategory = {
    name: "test-cat",
    calls: ["synchronize"],
    reason: "Ruby guards the body with Mutex#synchronize — the port has no analogue call.",
    note: "test evidence",
    rows: [{ package: "activerecord", tsFile: "model.ts", rubyName: "save" }],
  };

  it("matches on call name and, when given, the named rows only", () => {
    expect(matchesCategory(cat, entry("activerecord", "model.ts", "save", "synchronize"))).toBe(
      true,
    );
    // Right row, wrong call.
    expect(matchesCategory(cat, entry("activerecord", "model.ts", "save", "except"))).toBe(false);
    // Right call, a row the category does not name — the Relation-homonym trap.
    expect(matchesCategory(cat, entry("activerecord", "relation.ts", "size", "synchronize"))).toBe(
      false,
    );
    expect(matchesCategory(cat, entry("arel", "model.ts", "save", "synchronize"))).toBe(false);
  });

  it("matches every row with the call when the category names no rows", () => {
    const wide: ReasonCategory = { ...cat, rows: undefined };
    expect(matchesCategory(wide, entry("arel", "nodes/node.ts", "x", "synchronize"))).toBe(true);
  });

  it("rewrites seeded rows and skips reviewed ones unless forced", () => {
    const entries = [
      entry("activerecord", "model.ts", "save", "synchronize", DEFAULT_REASON),
      entry("activerecord", "model.ts", "save", "except", DEFAULT_REASON),
    ];
    const seeded = applyReason(entries, cat, false);
    expect(seeded.matched.map(keyOf)).toEqual([keyOf(entries[0])]);
    expect(seeded.skipped).toEqual([]);
    expect(seeded.next[0].reason).toBe(cat.reason);
    expect(seeded.next[1].reason).toBe(DEFAULT_REASON);

    const reviewed = [entry("activerecord", "model.ts", "save", "synchronize", "a real finding")];
    const guarded = applyReason(reviewed, cat, false);
    expect(guarded.matched).toEqual([]);
    expect(guarded.skipped.map(keyOf)).toEqual([keyOf(reviewed[0])]);
    expect(guarded.next[0].reason).toBe("a real finding");

    const forced = applyReason(reviewed, cat, true);
    expect(forced.matched.map(keyOf)).toEqual([keyOf(reviewed[0])]);
    expect(forced.skipped).toEqual([]);
    expect(forced.next[0].reason).toBe(cat.reason);
  });

  it("is idempotent: a row already carrying the category reason is neither matched nor skipped", () => {
    const already = [entry("activerecord", "model.ts", "save", "synchronize", cat.reason)];
    const result = applyReason(already, cat, false);
    expect(result.matched).toEqual([]);
    expect(result.skipped).toEqual([]);
  });

  it("round-trips a reason carrying an em-dash through the canonical serialization", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "set-reason-"));
    try {
      const { next } = applyReason(
        [entry("activerecord", "model.ts", "save", "synchronize", DEFAULT_REASON)],
        cat,
        false,
      );
      await writeSplitBaseline(next, [dir]);
      const text = await fs.readFile(path.join(dir, "activerecord", "model.json"), "utf-8");
      expect(text).toContain("—");
      expect(text).not.toContain("\\u2014");
      expect(
        await findNonCanonicalBaselines([path.join(dir, "activerecord", "model.json")]),
      ).toEqual([]);
      expect((await loadSplitBaseline([dir]))[0].reason).toBe(cat.reason);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("parses the category name in both spellings and reports a missing value", () => {
    expect(parseSetReason(["--report"])).toBe(undefined);
    expect(parseSetReason(["--set-reason", "mutex-sync-body"])).toBe("mutex-sync-body");
    expect(parseSetReason(["--set-reason=mutex-sync-body"])).toBe("mutex-sync-body");
    expect(parseSetReason(["--set-reason", "--dry-run"])).toBe("");
    expect(parseSetReason(["--set-reason"])).toBe("");
  });

  it("parses the shards named after --tighten, stopping at the next flag", () => {
    expect(parseTighten(["--report"])).toEqual([]);
    expect(parseTighten(["--tighten"])).toEqual([]);
    expect(parseTighten(["--tighten", "a/b.json", "c/d.json", "--no-regen"])).toEqual([
      "a/b.json",
      "c/d.json",
    ]);
  });

  it("defines every category with a distinct name, a reason and its evidence", () => {
    expect(new Set(REASON_CATEGORIES.map((c) => c.name)).size).toBe(REASON_CATEGORIES.length);
    for (const c of REASON_CATEGORIES) {
      expect(findCategory(c.name)).toBe(c);
      expect(c.calls.length).toBeGreaterThan(0);
      expect(c.reason.trim().length).toBeGreaterThan(0);
      expect(c.note.trim().length).toBeGreaterThan(0);
      expect(c.reason).not.toBe(DEFAULT_REASON);
    }
  });

  // The mode is only usable if the categories it ships have already been
  // applied — a matching row still carrying the seeded default means the
  // committed baseline and the table disagree.
  it("leaves no committed row matching a defined category unreviewed", async () => {
    const committed = await loadBaseline();
    for (const c of REASON_CATEGORIES) {
      const { matched, skipped } = applyReason(committed, c, false);
      expect({ name: c.name, matched: matched.length, skipped: skipped.length }).toEqual({
        name: c.name,
        matched: 0,
        skipped: 0,
      });
    }
  });
});

describe("the shared shards", () => {
  it("partitions into exactly the call-set rows and the RFC 0095/0129 foreign rows", async () => {
    const all = await loadSplitBaseline(BASELINE_DIRS);
    const foreign = await loadForeignRows();
    expect(foreign.every((r) => r.kind === "args" || r.kind === "rubyCompat")).toBe(true);
    expect((await loadBaseline()).length + foreign.length).toBe(all.length);
  });
});
