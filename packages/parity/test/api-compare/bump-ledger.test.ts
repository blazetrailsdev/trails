import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { parityConfig } from "../../lib/root.js";
import { RUBY_FILE_TS_OVERRIDES, rubyFileToTs } from "../../lib/conventions.js";
import {
  type BodyHashRecord,
  type BodyPin,
  loadManifestAt,
  loadManifestSync,
  manifestFile,
  manifestFiles,
  recordTsFiles,
  saveManifest,
} from "../../lib/api-compare/body-pins.js";
import {
  type LedgerRow,
  type Lock,
  addedRows,
  bumpOf,
  carrySeed,
  checkRows,
  clearedRows,
  forkedBeforeRef,
  movedSources,
  partitionLedgered,
  resolveRevisions,
  ledgerDir,
  ledgerPath,
  loadLedgerSource,
  saveLedger,
  liveRows,
  loadLedgered,
  definedMethods,
  heldPairs,
  ledgeredTsNames,
  ledgerTsFiles,
  pairedTsFiles,
  mixinHosts,
  saveLedgerFile,
  saveTestLedger,
  testLedgerPath,
  ledgerScope,
  skipLedgered,
  summaryLine,
  seedDiff,
  staleConstantRows,
  staleSignatureRows,
  withoutRemoved,
  testLedgerKey,
  testLedgerProblems,
  testRowKey,
  type TestLedgerRow,
} from "../../lib/api-compare/bump-ledger.js";
import {
  exceedances,
  ledgeredMeasure,
  staleMarks,
  tightened,
} from "../../lib/api-compare/param-name-mark.js";

const key = { package: "activerecord", rubyFile: "persistence.rb", rubyName: "save" };
const pin = (digest: string, rubyName = "save"): BodyPin => ({ ...key, rubyName, digest });
const record = (digest: string, rubyName = "save"): BodyHashRecord => ({
  ...key,
  rubyName,
  tsFile: "persistence.ts",
  tsName: rubyName,
  digest,
});
const row = (kind: LedgerRow["kind"], rubyName = "save"): LedgerRow => ({
  ...key,
  rubyName,
  kind,
  from: "v8.0.2",
  to: "v8.0.5.2",
});

describe("checkRows", () => {
  it("passes a drift row whose pin still differs and a removed row whose pair is gone", () => {
    expect(
      checkRows(
        [row("drift"), row("removed", "touch")],
        [pin("a"), pin("t", "touch")],
        [record("b")],
      ),
    ).toEqual([]);
  });

  it("reds a row whose pin matches the active digest as stale", () => {
    expect(checkRows([row("drift")], [pin("b")], [record("b")])).toEqual([
      { row: row("drift"), problem: "stale" },
    ]);
  });

  it("reds a row no pin names as unmatched", () => {
    expect(checkRows([row("drift")], [], [record("b")])).toEqual([
      { row: row("drift"), problem: "unmatched" },
    ]);
  });

  it("reds a row whose kind does not match its pair", () => {
    expect(checkRows([row("removed")], [pin("a")], [record("b")])).toEqual([
      { row: row("removed"), problem: "kind" },
    ]);
    expect(checkRows([row("drift")], [pin("a")], [])).toEqual([
      { row: row("drift"), problem: "kind" },
    ]);
  });
});

describe("addedRows", () => {
  it("finds rows the base ledger does not carry, which an unbumped PR may not add", () => {
    expect(addedRows([row("drift")], [row("drift"), row("drift", "touch")])).toEqual([
      row("drift", "touch"),
    ]);
  });
});

describe("liveRows and seedDiff", () => {
  it("drops the seed rows a PR re-pinned or pruned", () => {
    const current = new Map([[`${key.package} ${key.rubyFile} save`, "b"]]);
    const seed = [row("drift"), row("removed", "touch")];
    expect(liveRows(seed, [pin("b")], current)).toEqual([]);
    expect(liveRows(seed, [pin("a"), pin("t", "touch")], current)).toEqual(seed);
  });

  it("reds a ledger that differs from the recomputed seed", () => {
    expect(seedDiff([row("drift")], [row("drift")])).toEqual([]);
    expect(seedDiff([{ ...row("drift"), story: "s" }], [row("drift")])).toEqual([]);
    expect(seedDiff([], [row("drift")])).toEqual([{ row: row("drift"), problem: "seed" }]);
    expect(seedDiff([row("drift")], [])).toEqual([{ row: row("drift"), problem: "seed" }]);
    const moved = { ...row("drift"), to: "v8.1.4" };
    expect(seedDiff([moved], [row("drift")])).toEqual([{ row: moved, problem: "seed" }]);
  });
});

describe("loadLedgered", () => {
  it("reads every source's ledger, and an absent file ledgers nothing", async () => {
    await fs.mkdir(path.join(import.meta.dirname, "../../lib/api-compare/output"), {
      recursive: true,
    });
    const dir = await fs.mkdtemp(
      path.join(import.meta.dirname, "../../lib/api-compare/output", "ledger-"),
    );
    try {
      expect((await loadLedgered(dir))(key)).toBe(false);
      await saveLedgerFile(ledgerPath("rails", "activerecord", dir), [row("drift")]);
      const isLedgered = await loadLedgered(dir);
      expect(isLedgered(key)).toBe(true);
      expect(isLedgered({ ...key, rubyName: "touch" })).toBe(false);
      await saveLedgerFile(ledgerPath("rails", "activerecord", dir), []);
      expect((await loadLedgered(dir))(key)).toBe(false);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("saves one shard per package and removes the shards a save empties", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ledger-shards-"));
    try {
      const other = { ...row("drift"), package: "activesupport" };
      await saveLedger("rails", [other, row("drift")], dir);
      expect((await fs.readdir(ledgerDir("rails", dir))).sort()).toEqual([
        "activerecord.json",
        "activesupport.json",
      ]);
      expect(await loadLedgerSource("rails", dir)).toEqual([row("drift"), other]);
      await saveLedger("rails", [row("drift")], dir);
      expect(await fs.readdir(ledgerDir("rails", dir))).toEqual(["activerecord.json"]);
      await saveLedger("rails", [], dir);
      expect(await loadLedgerSource("rails", dir)).toEqual([]);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe("saveTestLedger", () => {
  it("writes no rows for a source that has no ledger directory", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "test-ledger-"));
    try {
      await saveLedger("libyaml", [], dir);
      await saveTestLedger("libyaml", [], dir);
      expect(await fs.readFile(testLedgerPath("libyaml", dir), "utf-8")).toBe("[]\n");
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

const lock = (ref: string): Lock => ({ sources: { rails: { ref }, arel: { ref: "1" } } });

describe("movedSources and forkedBeforeRef", () => {
  it("names the source whose ref moved", () => {
    expect(movedSources(lock("v8.0.2"), lock("v8.0.5.2"))).toEqual(["rails"]);
    expect(movedSources(lock("v8.0.2"), lock("v8.0.2"))).toEqual([]);
  });

  it("reds a body-pins edit forked before a ref move, and only then", () => {
    expect(forkedBeforeRef(lock("v8.0.2"), lock("v8.0.5.2"), true)).toEqual(["rails"]);
    expect(forkedBeforeRef(lock("v8.0.2"), lock("v8.0.5.2"), false)).toEqual([]);
    expect(forkedBeforeRef(lock("v8.0.5.2"), lock("v8.0.5.2"), true)).toEqual([]);
  });
});

describe("resolveRevisions", () => {
  const fakeGit =
    (answers: Record<string, string | null>) =>
    async (args: string[]): Promise<string | null> =>
      answers[args.join(" ")] ?? null;

  it("diffs a merge checkout's parents", async () => {
    const git = fakeGit({ "rev-parse --verify -q HEAD^2": "x", "merge-base HEAD^1 HEAD^2": "f\n" });
    expect(await resolveRevisions(git, "origin/main")).toEqual({
      base: "HEAD^1",
      head: "HEAD^2",
      fork: "f",
    });
  });

  it("diffs a branch against its merge base with the base branch", async () => {
    const git = fakeGit({ "merge-base origin/main HEAD": "f\n" });
    expect(await resolveRevisions(git, "origin/main")).toEqual({
      base: "f",
      head: "HEAD",
      fork: "f",
    });
  });

  it("reds a merge base that will not resolve instead of skipping the history arms", async () => {
    const merge = fakeGit({ "rev-parse --verify -q HEAD^2": "x" });
    expect(await resolveRevisions(merge, "origin/main")).toHaveProperty("error");
    expect(await resolveRevisions(fakeGit({}), "origin/main")).toHaveProperty("error");
  });
});

describe("carrySeed", () => {
  it("keeps a row ledgered at an earlier bump at its original from and story", () => {
    const earlier = { ...row("drift"), story: "s" };
    const seed = [{ ...row("drift"), from: "v8.0.5.2", to: "v8.1.4" }, row("drift", "touch")];
    expect(carrySeed(seed, [earlier])).toEqual([
      { ...row("drift"), to: "v8.1.4", story: "s" },
      row("drift", "touch"),
    ]);
    expect(
      seedDiff([{ ...earlier, to: "v8.1.4" }], carrySeed(seed.slice(0, 1), [earlier])),
    ).toEqual([]);
  });
});

describe("clearedRows", () => {
  const current = new Map([[`${key.package} ${key.rubyFile} save`, "b"]]);

  it("clears a re-pinned row and a pruned row", () => {
    expect(clearedRows([row("drift")], [pin("a")], [pin("b")], current)).toEqual([row("drift")]);
    const removed = row("removed", "touch");
    expect(clearedRows([removed], [pin("t", "touch")], [], current)).toEqual([removed]);
  });

  it("leaves a row the run did not touch, and one that was already unmatched", () => {
    expect(clearedRows([row("drift")], [pin("a")], [pin("a")], current)).toEqual([]);
    expect(clearedRows([row("drift")], [], [pin("b")], current)).toEqual([]);
  });
});

describe("partitionLedgered", () => {
  it("passes a ledgered DRIFT or STALE pin and keeps an unledgered one red", () => {
    const isLedgered = (k: { rubyName: string }) => k.rubyName === "save";
    expect(partitionLedgered([pin("a"), pin("t", "touch")], isLedgered)).toEqual({
      ledgered: [pin("a")],
      red: [pin("t", "touch")],
    });
  });
});

describe("bumpOf", () => {
  it("does not read a ref main moved after the fork as this PR's bump", () => {
    expect(bumpOf("rails", lock("v8.0.2"), lock("v8.0.5.2"), lock("v8.0.2"))).toEqual({
      kind: "none",
    });
  });

  it("takes a PR's own move from the base ref to the head ref", () => {
    expect(bumpOf("rails", lock("v8.0.2"), lock("v8.0.2"), lock("v8.0.5.2"))).toEqual({
      kind: "bump",
      from: "v8.0.2",
      to: "v8.0.5.2",
    });
  });

  it("asks a PR that moves a ref main also moved to rebase", () => {
    expect(bumpOf("rails", lock("v8.0.2"), lock("v8.0.5.2"), lock("v8.1.4"))).toEqual({
      kind: "rebase",
    });
  });
});

describe("ledgerScope", () => {
  const rows: LedgerRow[] = [
    {
      package: "activerecord",
      rubyFile: "core.rb",
      rubyName: "inspect",
      kind: "drift",
      from: "v8.0.2",
      to: "v8.0.5.2",
    },
    {
      package: "activerecord",
      rubyFile: "gone.rb",
      rubyName: "gone",
      kind: "removed",
      from: "v8.0.2",
      to: "v8.0.5.2",
    },
  ];
  const hashes: BodyHashRecord[] = [
    {
      package: "activerecord",
      rubyFile: "core.rb",
      rubyName: "inspect",
      tsFile: "core.ts",
      tsName: "inspect",
      digest: "b",
    },
    {
      package: "activerecord",
      rubyFile: "core.rb",
      rubyName: "hash",
      tsFile: "core.ts",
      tsName: "hash",
      digest: "c",
    },
  ];
  const scope = ledgerScope(rows, hashes);

  it("lint-call-mismatches: skips a call row on a drifted pair, counts its neighbour", () => {
    const calls = [
      {
        package: "activerecord",
        tsFile: "core.ts",
        rubyName: "inspect",
        call: "inspection_filter",
      },
      { package: "activerecord", tsFile: "core.ts", rubyName: "hash", call: "id" },
    ];
    const { counted, skipped } = skipLedgered(calls, scope.ts);
    expect(skipped.map((r) => r.rubyName)).toEqual(["inspect"]);
    expect(counted.map((r) => r.rubyName)).toEqual(["hash"]);
  });

  it("lint-call-mismatches: skips a stale baseline row on a removed pair", () => {
    const stale = { package: "activerecord", tsFile: "gone.ts", rubyName: "gone", call: "x" };
    expect(scope.ts(stale)).toBe(true);
    expect(scope.ts({ ...stale, rubyName: "kept" })).toBe(false);
    expect(scope.ts({ ...stale, tsFile: "other.ts" })).toBe(false);
  });

  it("lint-call-args: reads a mismatch by its Ruby file", () => {
    const shape = { package: "activerecord", rubyFile: "core.rb", rubyName: "inspect" };
    expect(scope.pair(shape)).toBe(true);
    expect(scope.pair({ ...shape, rubyName: "hash" })).toBe(false);
  });

  it("lint-ruby-compat-calls: skips a rubyCompat row on a drifted pair only", () => {
    const rows = [
      {
        package: "activerecord",
        tsFile: "core.ts",
        rubyName: "inspect",
        call: "dup",
        kind: "rubyCompat",
      },
      {
        package: "activerecord",
        tsFile: "core.ts",
        rubyName: "hash",
        call: "dup",
        kind: "rubyCompat",
      },
    ];
    expect(skipLedgered(rows, scope.ts).counted).toHaveLength(1);
  });

  it("receipt-audit: skips a tag on a drifted pair by its TS name", () => {
    const tags = [
      { package: "activerecord", tsFile: "core.ts", tsName: "inspect", call: "x" },
      { package: "activerecord", tsFile: "core.ts", tsName: "hash", call: "x" },
    ];
    const { counted, skipped } = skipLedgered(tags, scope.tsName);
    expect([counted.length, skipped.length]).toEqual([1, 1]);
  });

  it("receipt-audit: skips an uncompared tag on a removed pair", () => {
    const tag = { package: "activerecord", tsFile: "gone.ts", tsName: "gone", call: "x" };
    expect(scope.tsName(tag)).toBe(true);
    expect(scope.tsName({ ...tag, tsName: "kept" })).toBe(false);
    expect(scope.tsName({ ...tag, tsFile: "other.ts" })).toBe(false);
  });

  it("an empty ledger skips nothing", () => {
    expect(
      ledgerScope([], hashes).ts({
        package: "activerecord",
        tsFile: "core.ts",
        rubyName: "inspect",
      }),
    ).toBe(false);
  });

  it("lint-param-names: skips a param row on a drifted pair, counts its neighbour", () => {
    const params = [
      { package: "activerecord", rubyFile: "core.rb", rubyName: "inspect", position: 0 },
      { package: "activerecord", rubyFile: "core.rb", rubyName: "hash", position: 0 },
    ];
    const { counted, skipped } = skipLedgered(params, scope.pair);
    expect(skipped.map((r) => r.rubyName)).toEqual(["inspect"]);
    expect(counted.map((r) => r.rubyName)).toEqual(["hash"]);
  });

  it("lint-block-params: skips a block row on a removed pair, counts another file's", () => {
    const blocks = [
      { package: "activerecord", rubyFile: "gone.rb", rubyName: "gone", tsName: "gone" },
      { package: "activerecord", rubyFile: "other.rb", rubyName: "gone", tsName: "gone" },
    ];
    const { counted, skipped } = skipLedgered(blocks, scope.pair);
    expect(skipped.map((r) => r.rubyFile)).toEqual(["gone.rb"]);
    expect(counted.map((r) => r.rubyFile)).toEqual(["other.rb"]);
  });

  it("lint-arm-throws: skips a missing-throw arm on a drifted pair only", () => {
    const arms = [
      { package: "activerecord", rubyFile: "core.rb", rubyName: "inspect", missing: ["throw"] },
      { package: "activerecord", rubyFile: "core.rb", rubyName: "hash", missing: ["throw"] },
    ];
    const { counted, skipped } = skipLedgered(arms, scope.pair);
    expect([skipped.length, counted[0].rubyName]).toEqual([1, "hash"]);
  });

  it("lint-extra-surface-ratchet: subtracts only a member on a removed pair", () => {
    const pkg = {
      package: "activerecord",
      totalExtras: 3,
      totalNovel: 2,
      noCounterpartFiles: 0,
      extraFiles: [
        {
          tsFile: "gone.ts",
          rubyFile: "gone.rb",
          extras: [
            { name: "gone", kind: "novel" },
            { name: "invented", kind: "novel" },
          ],
        },
        { tsFile: "core.ts", rubyFile: "core.rb", extras: [{ name: "inspect", kind: "moved" }] },
      ],
    };
    const { packages, skipped } = withoutRemoved([pkg], scope);
    expect(skipped).toBe(1);
    expect([packages[0].totalExtras, packages[0].totalNovel]).toEqual([2, 1]);
  });

  it("lint-extra-surface-ratchet: subtracts an @internal name on a removed pair", () => {
    const pkg = {
      package: "activerecord",
      totalExtras: 0,
      totalNovel: 0,
      noCounterpartFiles: 0,
      totalInternal: 2,
      internalFiles: [{ tsFile: "gone.ts", names: ["gone", "kept"] }],
      extraFiles: [],
    };
    const { packages, skipped } = withoutRemoved([pkg], scope);
    expect([skipped, packages[0].totalInternal]).toEqual([1, 1]);
  });

  it("lint-extra-surface-ratchet: subtracts an @internal name on a drifted pair", () => {
    const pkg = {
      package: "activerecord",
      totalExtras: 0,
      totalNovel: 0,
      noCounterpartFiles: 0,
      totalInternal: 2,
      internalFiles: [{ tsFile: "core.ts", names: ["inspect", "hash"] }],
      extraFiles: [],
    };
    expect(withoutRemoved([pkg], scope).packages[0].totalInternal).toBe(1);
  });

  it("lint-extra-surface-ratchet: subtracts every extra of a file whose Ruby file is gone", () => {
    const pkg = {
      package: "activerecord",
      totalExtras: 4,
      totalNovel: 1,
      noCounterpartFiles: 2,
      extraFiles: [
        {
          tsFile: "gone.ts",
          rubyFile: null,
          extras: [
            { name: "gone", kind: "moved" },
            { name: "inheritedName", kind: "moved" },
            { name: "Gone", kind: "novel" },
          ],
        },
        { tsFile: "new.ts", rubyFile: null, extras: [{ name: "invented", kind: "moved" }] },
      ],
    };
    const { packages, skipped } = withoutRemoved([pkg], scope);
    expect(skipped).toBe(3);
    expect(packages[0]).toMatchObject({ totalExtras: 1, totalNovel: 0, noCounterpartFiles: 1 });
  });

  it("rails-private lints: names every TS spelling a ledgered pair may be declared at", () => {
    const names = ledgeredTsNames(rows, new Map(), new Set(), []).map(
      (k) => `${k.tsFile} ${k.tsName}`,
    );
    expect(names).toEqual(expect.arrayContaining(["core.ts inspect", "gone.ts gone"]));
    expect(names).not.toContain("core.ts hash");
  });

  it("rails-private lints: a signature row holds no name and no deprecation", () => {
    const sig: LedgerRow = { ...rows[0], rubyName: "hash", kind: "signature" };
    expect(ledgeredTsNames([sig], new Map(), new Set(), [])).toEqual([]);
    expect([...heldPairs([sig, rows[0]])]).toEqual(["activerecord core.rb inspect"]);
  });
});

describe("signature rows", () => {
  const sig: LedgerRow = { ...key, kind: "signature", from: "v8.0.2", to: "v8.0.5.2" };
  it("checkRows passes a signature row on an unchanged pin and reds one on a removed pair", () => {
    expect(checkRows([sig], [pin("a")], [record("a")])).toEqual([]);
    expect(checkRows([sig], [pin("a")], []).map((p) => p.problem)).toEqual(["kind"]);
  });
  it("staleSignatureRows reds a row no param or block row still names", () => {
    expect(staleSignatureRows([sig], [key])).toEqual([]);
    expect(staleSignatureRows([sig], [])).toEqual([sig]);
  });
});

describe("signature rows reach the signature gates only", () => {
  const sigRow: LedgerRow = { ...key, kind: "signature", from: "v8.0.2", to: "v8.0.5.2" };
  const hashes: BodyHashRecord[] = [record("a")];
  const scope = ledgerScope([sigRow], hashes);

  it("a call row on a signature pair is still counted by the call ratchets", () => {
    expect(scope.pair(key)).toBe(false);
    expect(scope.ts({ package: key.package, tsFile: "persistence.ts", rubyName: "save" })).toBe(
      false,
    );
    expect(scope.signaturePair(key)).toBe(true);
  });

  it("lint-block-params: a ledgered row neither grows the mark nor lets --tighten write it down", () => {
    const gated = ["activerecord"];
    const marks = { activerecord: { total: 1, byFile: { "persistence.rb": 1 } } };
    const rows = [
      { ...key, tsName: "save" },
      { ...key, tsName: "save" },
    ];
    const { current, measured, skipped } = ledgeredMeasure(rows, scope.signaturePair, gated);
    expect(skipped).toBe(2);
    expect(exceedances(marks, current, gated)).toEqual([]);
    expect(staleMarks(marks, measured, gated)).toEqual([]);
    expect(tightened(marks, measured, gated)).toEqual(marks);
  });

  it("lint-param-names: an unledgered row on another pair still grows the mark", () => {
    const gated = ["activerecord"];
    const marks = { activerecord: { total: 0, byFile: {} } };
    const rows = [{ package: "activerecord", rubyFile: "core.rb", rubyName: "inspect" }];
    const { current } = ledgeredMeasure(rows, scope.signaturePair, gated);
    expect(exceedances(marks, current, gated).map((v) => v.dimension)).toEqual([
      "total",
      "core.rb",
    ]);
  });
});

describe("constant rows", () => {
  const constRow: LedgerRow = {
    package: "actioncable",
    rubyFile: "subscription_adapter/redis.rb",
    rubyName: "ConnectionError",
    kind: "constant",
    from: "v8.0.2",
    to: "v8.0.5.2",
  };
  const pkg = (names: string[]) => ({
    package: "actioncable",
    totalExtras: names.length,
    totalNovel: 0,
    noCounterpartFiles: 0,
    extraFiles: [
      {
        tsFile: "subscription-adapter/redis.ts",
        rubyFile: "subscription_adapter/redis.rb",
        extras: names.map((name) => ({ name, kind: "moved" })),
      },
    ],
  });

  it("lint-extra-surface-ratchet: subtracts the removed constant, counts another name", () => {
    const scope = ledgerScope([constRow], []);
    const { packages, skipped } = withoutRemoved([pkg(["ConnectionError", "Invented"])], scope);
    expect([skipped, packages[0].totalExtras]).toEqual([1, 1]);
    expect(scope.pair(constRow)).toBe(false);
  });

  it("checkRows leaves a constant row to the extra-surface gate", () => {
    expect(checkRows([constRow], [], [])).toEqual([]);
  });

  it("staleConstantRows reds a row once the TS name is no longer extra", () => {
    expect(staleConstantRows([constRow], [pkg(["ConnectionError"])])).toEqual([]);
    expect(staleConstantRows([constRow], [pkg([])])).toEqual([constRow]);
  });
});

describe("member rows and mixin hosts", () => {
  const memberRow: LedgerRow = {
    package: "activerecord",
    rubyFile: "connection_adapters/abstract/quoting.rb",
    rubyName: "lookup_cast_type",
    kind: "member",
    from: "v8.0.5.2",
    to: "v8.1.4.1",
  };
  const ruby = {
    packages: {
      activerecord: {
        modules: {
          "ActiveRecord::ConnectionAdapters::Quoting": {
            file: "connection_adapters/abstract/quoting.rb",
          },
          "ActiveRecord::ConnectionAdapters::PostgreSQL::Quoting": {
            file: "connection_adapters/postgresql/quoting.rb",
          },
        },
        classes: {
          "ActiveRecord::ConnectionAdapters::AbstractAdapter": {
            file: "connection_adapters/abstract_adapter.rb",
            includes: ["Quoting"],
          },
          "ActiveRecord::ConnectionAdapters::PostgreSQLAdapter": {
            file: "connection_adapters/postgresql_adapter.rb",
            includes: ["PostgreSQL::Quoting"],
          },
        },
      },
    },
  };
  const at = (tsFile: string) => ({ package: "activerecord", tsFile, tsName: "lookupCastType" });

  it("mixinHosts resolves an include from the includer's namespace outward", () => {
    expect([...mixinHosts(ruby)]).toEqual([
      [
        "activerecord connection_adapters/abstract/quoting.rb",
        new Set(["connection_adapters/abstract_adapter.rb"]),
      ],
      [
        "activerecord connection_adapters/postgresql/quoting.rb",
        new Set(["connection_adapters/postgresql_adapter.rb"]),
      ],
    ]);
  });

  it("skips a removed member by its TS spelling, on its file and on a file that mixes it in", () => {
    const scope = ledgerScope([memberRow], [], mixinHosts(ruby));
    expect(scope.removedTsName(at("connection-adapters/abstract/quoting.ts"))).toBe(true);
    expect(scope.removedTsName(at("connection-adapters/abstract-adapter.ts"))).toBe(true);
    expect(scope.removedTsName(at("connection-adapters/postgresql-adapter.ts"))).toBe(false);
    expect(
      ledgerScope([memberRow], []).removedTsName(at("connection-adapters/abstract-adapter.ts")),
    ).toBe(false);
    expect(scope.pair(memberRow)).toBe(false);
  });

  it("ledgeredTsNames holds a host file unless it defines an un-ledgered method of that name", () => {
    const files = (defined: string[], rows = [memberRow]) =>
      ledgeredTsNames(rows, mixinHosts(ruby), new Set(defined), [])
        .filter((k) => k.tsName === "lookupCastType")
        .map((k) => k.tsFile);
    const own = "connection-adapters/abstract/quoting.ts";
    const host = "connection-adapters/abstract-adapter.ts";
    const live = "activerecord connection_adapters/abstract_adapter.rb lookup_cast_type";
    expect(files([])).toEqual([own, host]);
    expect(files([live])).toEqual([own]);
    const hostRow = { ...memberRow, rubyFile: "connection_adapters/abstract_adapter.rb" };
    expect(files([live], [memberRow, hostRow])).toEqual([own, host]);
  });

  it("definedMethods keys each method by the file that defines it", () => {
    const api = {
      packages: {
        activerecord: {
          modules: {
            "ActiveRecord::Core": {
              file: "core.rb",
              instanceMethods: [{ name: "inspect" }, { name: "reopened", file: "base.rb" }],
              classMethods: [{ name: "find" }],
            },
          },
        },
      },
    };
    expect([...definedMethods(api)]).toEqual([
      "activerecord core.rb inspect",
      "activerecord base.rb reopened",
      "activerecord core.rb find",
    ]);
  });

  it("checkRows leaves a member row to the extra-surface gate", () => {
    expect(checkRows([memberRow], [], [])).toEqual([]);
  });

  it("staleConstantRows reds a member row once no extra or internal name spells it", () => {
    const pkg = (extras: string[], internal: string[]) => ({
      package: "activerecord",
      totalExtras: extras.length,
      totalNovel: 0,
      noCounterpartFiles: 0,
      internalFiles: [{ tsFile: "connection-adapters/abstract/quoting.ts", names: internal }],
      extraFiles: [
        {
          tsFile: "connection-adapters/abstract/quoting.ts",
          rubyFile: "connection_adapters/abstract/quoting.rb",
          extras: extras.map((name) => ({ name, kind: "moved" })),
        },
      ],
    });
    expect(staleConstantRows([memberRow], [pkg(["lookupCastType"], [])])).toEqual([]);
    expect(staleConstantRows([memberRow], [pkg([], ["lookupCastType"])])).toEqual([]);
    expect(staleConstantRows([memberRow], [pkg([], [])])).toEqual([memberRow]);
  });
});

describe("testLedgerProblems", () => {
  const testRow = (p: string, kind: TestLedgerRow["kind"] = "changed"): TestLedgerRow => ({
    package: "activerecord",
    rubyFile: "cases/base_test.rb",
    path: p,
    kind,
    from: "v8.0.2",
    to: "v8.0.5.2",
  });

  it("keys a moved row by its new path", () => {
    const moved = { ...testRow("A > old"), kind: "moved" as const, toPath: "B > old" };
    expect(testRowKey(moved)).toBe(testLedgerKey("activerecord", "cases/base_test.rb", "B > old"));
  });

  it("reds a row whose TS test now agrees, and one that matches nothing", () => {
    const rows = [testRow("T > held"), testRow("T > agrees"), testRow("T > gone")];
    const k = (p: string) => testLedgerKey("activerecord", "cases/base_test.rb", p);
    const problems = testLedgerProblems(
      rows,
      new Set(["activerecord"]),
      new Set([k("T > held"), k("T > agrees")]),
      new Set([k("T > held")]),
    );
    expect(problems.map((p) => [p.row.path, p.problem])).toEqual([
      ["T > agrees", "stale"],
      ["T > gone", "unmatched"],
    ]);
  });

  it("judges no row of a package the run did not compare", () => {
    expect(testLedgerProblems([testRow("T > x")], new Set(), new Set(), new Set())).toEqual([]);
  });
});

describe("summaryLine", () => {
  it("tallies rows by package and kind, or says none", () => {
    expect(summaryLine("rack", [])).toBe("bump-ledger rows: rack none");
    const row: LedgerRow = {
      package: "arel",
      rubyFile: "a.rb",
      rubyName: "x",
      kind: "drift",
      from: "a",
      to: "b",
    };
    expect(summaryLine("rails", [row, { ...row, rubyName: "y" }])).toBe(
      "bump-ledger rows: rails arel:drift=2",
    );
  });
});

describe("loadManifestAt", () => {
  it("reads every body-pins shard committed at a revision", async () => {
    const pin = (pkg: string, rubyName: string): BodyPin => ({
      package: pkg,
      rubyFile: "base.rb",
      rubyName,
      digest: "d",
    });
    const blobs: Record<string, BodyPin[]> = {
      "rev:packages/b/parity/body-pins.json": [pin("b", "y")],
      "rev:packages/a/parity/body-pins.json": [pin("a", "z"), pin("a", "x")],
    };
    const git = async (args: string[]): Promise<string | null> => {
      if (args[0] === "ls-tree") {
        const paths = ["packages/actionpack/parity/body-pins.json"];
        expect(args.slice(0, 5)).toEqual(["ls-tree", "-r", "--name-only", "rev", "--"]);
        expect(args.slice(5)).toEqual(expect.arrayContaining(paths));
        return "packages/b/parity/body-pins.json\npackages/a/parity/body-pins.json\n";
      }
      const blob = blobs[args[1]];
      return blob ? JSON.stringify(blob) : null;
    };
    expect(await loadManifestAt(git, "rev")).toEqual([pin("a", "x"), pin("a", "z"), pin("b", "y")]);
  });

  it("answers no pins where the revision has no shards", async () => {
    expect(await loadManifestAt(async () => null, "rev")).toEqual([]);
  });
});

describe("manifestFile", () => {
  it("shards the pins into the package's registerDir and reads them back", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "body-pins-"));
    try {
      const pkg = { name: "gem", tsRoot: "lib", rubyNamespaces: ["gem"], registerDir: "registers" };
      const config = { ...parityConfig, packages: [pkg] } as unknown as typeof parityConfig;
      const pins = [{ package: "gem", rubyFile: "gem.rb", rubyName: "x", digest: "d" }];
      await saveManifest(pins, root, config);
      expect(await fs.readdir(root)).toEqual(["registers"]);
      expect(manifestFile("gem", root, config)).toBe(path.join(root, "registers/body-pins.json"));
      expect(loadManifestSync(root, config)).toEqual(pins);
      const git = async (args: string[]) =>
        args[0] === "ls-tree" ? args.slice(5).join("\n") : JSON.stringify(pins);
      expect(await loadManifestAt(git, "rev", config)).toEqual(pins);
    } finally {
      await fs.rm(root, { recursive: true });
    }
  });

  it("keeps every committed pin in the shard that holds it", async () => {
    for (const file of manifestFiles()) {
      const pins = JSON.parse(await fs.readFile(file, "utf-8")) as BodyPin[];
      expect(new Set(pins.map((pin) => manifestFile(pin.package)))).toEqual(new Set([file]));
    }
  });

  it("shards a namespace into the trails package that ports it", () => {
    expect(manifestFile("actiondispatch")).toMatch(
      /packages\/actionpack\/parity\/body-pins\.json$/,
    );
    expect(manifestFile("loofah")).toMatch(/packages\/html-sanitizer\/parity\/body-pins\.json$/);
    expect(manifestFile("rake")).toMatch(/packages\/rake\/parity\/body-pins\.json$/);
  });
});

describe("ledgerTsFiles", () => {
  const [pkg, rubyFile] = Object.keys(RUBY_FILE_TS_OVERRIDES)
    .map((k) => k.split(":") as [string, string])
    .find(([p, f]) => rubyFileToTs(f, p) !== rubyFileToTs(f, p, false))!;
  const row: LedgerRow = {
    package: pkg,
    rubyFile,
    rubyName: "gone_method",
    kind: "removed",
    from: "v8.0.5.2",
    to: "v8.1.4.1",
  };
  const tsFile = rubyFileToTs(rubyFile, pkg);
  const off = (scope: ReturnType<typeof ledgerScope>) =>
    scope.removedTsName({ package: pkg, tsFile, tsName: "goneMethod" });

  it("holds a row whose pair lives outside the convention path, for the ratchet and both lints", () => {
    expect(tsFile).not.toBe(rubyFileToTs(rubyFile, pkg, false));
    expect(ledgerTsFiles(row, new Map(), new Set(), new Set())).toEqual([tsFile]);
    expect(off(ledgerScope([row], []))).toBe(true);
    expect(ledgeredTsNames([row], new Map(), new Set(), [])).toContainEqual({
      package: pkg,
      tsFile,
      tsName: "goneMethod",
    });
  });

  it("holds a removed row at a TS file a surviving pin of its Ruby file records, for the ratchet and both lints", () => {
    const pair = {
      package: pkg,
      rubyFile,
      rubyName: "kept",
      tsFile: "elsewhere.ts",
      tsName: "kept",
      digest: "d",
    };
    const pins = recordTsFiles([pair], [{ package: pkg, rubyFile, rubyName: "kept", digest: "d" }]);
    expect(pins[0].tsFiles).toEqual(["elsewhere.ts"]);
    const paired = pairedTsFiles(pins);
    const at = { package: pkg, tsFile: "elsewhere.ts", tsName: "goneMethod" };
    expect(ledgerScope([row], [pair], new Map(), new Set(), paired).removedTsName(at)).toBe(true);
    expect(ledgerScope([row], [pair]).removedTsName(at)).toBe(true);
    expect(ledgerScope([row], []).removedTsName(at)).toBe(false);
    expect(ledgeredTsNames([row], new Map(), new Set(), pins)).toContainEqual(at);
    expect(ledgeredTsNames([row], new Map(), new Set(), []).map((k) => k.tsFile)).not.toContain(
      "elsewhere.ts",
    );
  });

  it("holds a drift row at its own pin's tsFiles, not a sibling's", () => {
    const pins: BodyPin[] = [
      { package: pkg, rubyFile, rubyName: "kept", digest: "d", tsFiles: ["elsewhere.ts"] },
      { package: pkg, rubyFile, rubyName: "drifted", digest: "d", tsFiles: ["own.ts"] },
    ];
    const drift: LedgerRow = { ...row, rubyName: "drifted", kind: "drift" };
    const files = ledgeredTsNames([drift], new Map(), new Set(), pins).map((k) => k.tsFile);
    expect(files).toContain("own.ts");
    expect(files).not.toContain("elsewhere.ts");
  });

  it("records no tsFiles for a pin paired at its convention path", () => {
    const pair = { package: pkg, rubyFile, rubyName: "kept", tsFile, tsName: "kept", digest: "d" };
    const pin = { package: pkg, rubyFile, rubyName: "kept", digest: "d", tsFiles: ["old.ts"] };
    expect(recordTsFiles([pair], [pin])[0]).not.toHaveProperty("tsFiles");
  });

  it("applies the host-file veto to the extra-surface ratchet too", () => {
    const hosts = new Map([[`${pkg} ${rubyFile}`, new Set(["host.rb"])]]);
    const at = { package: pkg, tsFile: rubyFileToTs("host.rb", pkg), tsName: "goneMethod" };
    expect(ledgerScope([row], [], hosts).removedTsName(at)).toBe(true);
    const live = new Set([`${pkg} host.rb gone_method`]);
    expect(ledgerScope([row], [], hosts, live).removedTsName(at)).toBe(false);
    expect(ledgeredTsNames([row], hosts, live, []).map((k) => k.tsFile)).not.toContain(at.tsFile);
  });
});
