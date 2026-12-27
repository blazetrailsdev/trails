import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFile } from "child_process";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import { serializeBaseline } from "../../lib/api-compare/baseline-json.js";

const root = vi.hoisted(() => ({ dir: "" }));
vi.mock("../../lib/api-compare/config.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api-compare/config.js")>()),
  get ROOT_DIR() {
    return root.dir;
  },
  get SCRIPT_DIR() {
    return `${root.dir}/packages/parity/lib/api-compare`;
  },
  get OUTPUT_DIR() {
    return `${root.dir}/packages/parity/lib/api-compare/output`;
  },
}));

const { PACKAGES } = await import("../../lib/api-compare/config.js");

const RUBY_FILE = "activerecord/lib/active_record/relation/query_methods.rb";
const TS_FILE = "relation/query-methods.ts";
const LEDGERED = "where";
const UNLEDGERED = "order";

async function writeJson(rel: string, value: unknown): Promise<void> {
  const file = path.join(root.dir, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, serializeBaseline(value));
}

const output = (file: string, value: unknown) =>
  writeJson(`packages/parity/lib/api-compare/output/${file}`, value);

beforeEach(async () => {
  root.dir = await fs.mkdtemp(path.join(os.tmpdir(), "bump-ledger-gates-"));
  vi.resetModules();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  await writeJson("vendor/rails/bump-ledger/pairs/activerecord.json", [
    {
      package: "activerecord",
      rubyFile: RUBY_FILE,
      rubyName: LEDGERED,
      kind: "drift",
      from: "v8.0.2",
      to: "v8.0.5",
    },
  ]);
  await writeJson("vendor/rails/bump-ledger/pairs/activesupport.json", [
    {
      package: "activesupport",
      rubyFile: "activesupport/lib/active_support/inflector/inflections.rb",
      rubyName: "to_regex",
      kind: "drift",
      from: "v8.0.2",
      to: "v8.0.5",
    },
  ]);
  await output("body-hashes.json", {
    packages: PACKAGES,
    hashes: [
      ...[LEDGERED, UNLEDGERED].map((rubyName) => ({
        package: "activerecord",
        rubyFile: RUBY_FILE,
        rubyName,
        tsFile: TS_FILE,
        tsName: rubyName,
        digest: "x",
      })),
      ...["to_regex", "to_s"].map((rubyName) => ({
        package: "activesupport",
        rubyFile: "activesupport/lib/active_support/inflector/inflections.rb",
        rubyName,
        tsFile: "inflector/inflections.ts",
        tsName: rubyName === "to_s" ? "toS" : "toRegex",
        digest: "x",
      })),
    ],
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await fs.rm(root.dir, { recursive: true, force: true });
});

const callRow = (rubyName: string, reason: string) => ({
  package: "activerecord",
  tsFile: TS_FILE,
  rubyName,
  call: "spawn",
  reason,
});

const mismatchArtifact = (rubyNames: string[]) => ({
  packages: PACKAGES,
  mismatches: rubyNames.map((rubyName) => ({
    package: "activerecord",
    tsFile: TS_FILE,
    rubyName,
    missing: ["spawn → spawn|_spawn"],
  })),
});

describe("lint-param-names main", () => {
  it.each([
    ["activerecord", [LEDGERED], 0],
    ["activerecord", [], 1],
    ["redis", [LEDGERED], 0],
    ["redis", [], 1],
  ])(
    "holds a %s signature row only while an arity mismatch %j is on it",
    async (pkg, names, code) => {
      vi.stubEnv("API_COMPARE_ALLOW_STALE_BUILD", "1");
      const pair = { package: pkg, rubyFile: RUBY_FILE };
      await writeJson("vendor/rails/bump-ledger/pairs/activerecord.json", []);
      await writeJson(
        `vendor/${pkg === "redis" ? "redis" : "rails"}/bump-ledger/pairs/${pkg}.json`,
        [{ ...pair, rubyName: LEDGERED, kind: "signature", from: "v8.0.2", to: "v8.0.5" }],
      );
      await output("param-name-mismatches.json", { packages: PACKAGES, mismatches: [] });
      await output("block-param-mismatches.json", { packages: PACKAGES, mismatches: [] });
      const mismatches = names.map((rubyName) => ({ ...pair, rubyName }));
      await output("arity-mismatches.json", { packages: PACKAGES, mismatches });
      const { GATED_PACKAGES, writeMarks } =
        await import("../../lib/api-compare/param-name-mark.js");
      expect(GATED_PACKAGES.includes(pkg)).toBe(pkg === "activerecord");
      const zero = { total: 0, byFile: {} };
      await writeMarks(Object.fromEntries(GATED_PACKAGES.map((name) => [name, zero])));
      const { main } = await import("../../lib/api-compare/lint-param-names.js");
      expect(await main([]), vi.mocked(console.error).mock.calls.join()).toBe(code);
    },
  );
});

describe("lint-call-mismatches main", () => {
  it("--write keeps a ledgered baseline row, seeds no ledgered artifact row, and marks count it", async () => {
    const lint = await import("../../lib/api-compare/lint-call-mismatches.js");
    const { loadMarks } = await import("../../lib/api-compare/unreviewed-ratchet.js");
    const kept = { ...callRow(LEDGERED, lint.DEFAULT_REASON), call: "merge" };
    await lint.writeSplitBaseline([kept], lint.BASELINE_DIRS);
    await output("call-mismatches.json", mismatchArtifact([LEDGERED, UNLEDGERED]));

    expect(await lint.gate(true, false, false)).toBe(0);

    expect(await lint.loadBaseline()).toEqual([callRow(UNLEDGERED, lint.DEFAULT_REASON), kept]);
    const marks = await loadMarks(lint.MARK_DIRS);
    expect(marks.get(lint.relPathFor(kept))).toBe(1);
  });

  for (const [rubyName, code] of [
    [LEDGERED, 0],
    [UNLEDGERED, 1],
  ] as const) {
    it(`gates a NEW row on ${rubyName} with exit ${code}`, async () => {
      const lint = await import("../../lib/api-compare/lint-call-mismatches.js");
      await output("call-mismatches.json", mismatchArtifact([rubyName]));
      expect(await lint.gate(false, false, false)).toBe(code);
    });

    it(`gates a STALE row on ${rubyName} with exit ${code}`, async () => {
      const lint = await import("../../lib/api-compare/lint-call-mismatches.js");
      await lint.writeSplitBaseline([callRow(rubyName, "reviewed")], lint.BASELINE_DIRS);
      await output("call-mismatches.json", mismatchArtifact([]));
      expect(await lint.gate(false, false, false)).toBe(code);
    });

    it(`gates a STALE tag on ${rubyName} with exit ${code}`, async () => {
      const lint = await import("../../lib/api-compare/lint-call-mismatches.js");
      await output("call-mismatches.json", {
        ...mismatchArtifact([]),
        staleTags: [{ package: "activerecord", tsFile: TS_FILE, tsName: rubyName, call: "spawn" }],
      });
      expect(await lint.gate(false, false, false)).toBe(code);
    });
  }
});

const argRow = (rubyName: string) => ({
  package: "activerecord",
  tsFile: TS_FILE,
  rubyName,
  call: "spawn",
  kind: "args" as const,
  rubyArgs: ["a"],
});

const argArtifact = (rubyNames: string[]) => ({
  packages: PACKAGES,
  compared: rubyNames.length,
  mismatches: rubyNames.map((rubyName) => ({
    ...argRow(rubyName),
    rubyFile: RUBY_FILE,
    tsName: rubyName,
    class: "shape",
    tsArgs: [],
  })),
});

describe("lint-call-args main", () => {
  beforeEach(async () => {
    await output("ts-api.json", { packages: {} });
    await output("ar-closure.json", { files: {} });
  });

  it("--write keeps a ledgered baseline row and seeds no ledgered artifact row", async () => {
    const lint = await import("../../lib/api-compare/lint-call-args.js");
    const { BASELINE_DIRS, writeSplitBaseline } =
      await import("../../lib/api-compare/lint-call-mismatches.js");
    const kept = { ...argRow(LEDGERED), call: "merge", reason: "reviewed" };
    await writeSplitBaseline([kept], BASELINE_DIRS);
    await output("call-arg-mismatches.json", argArtifact([LEDGERED, UNLEDGERED]));

    expect(await lint.gate(true)).toBe(0);

    expect(await lint.loadBaseline()).toEqual([
      { ...argRow(UNLEDGERED), reason: lint.DEFAULT_REASON },
      kept,
    ]);
  });

  for (const [rubyName, code] of [
    [LEDGERED, 0],
    [UNLEDGERED, 1],
  ] as const) {
    it(`gates a naming row on ${rubyName} with exit ${code}`, async () => {
      const lint = await import("../../lib/api-compare/lint-call-args.js");
      const [row] = argArtifact([rubyName]).mismatches;
      await output("call-arg-mismatches.json", {
        ...argArtifact([]),
        mismatches: [{ ...row, class: "naming" }],
      });
      expect(await lint.gate(false)).toBe(code);
    });

    it(`gates a STALE name tag on ${rubyName} with exit ${code}`, async () => {
      const lint = await import("../../lib/api-compare/lint-call-args.js");
      const tag = { package: "activerecord", tsFile: TS_FILE, tsName: rubyName, call: "spawn" };
      await output("call-arg-mismatches.json", { ...argArtifact([]), staleNameTags: [tag] });
      expect(await lint.gate(false)).toBe(code);
    });

    it(`gates a STALE tag on ${rubyName} with exit ${code}`, async () => {
      const lint = await import("../../lib/api-compare/lint-call-args.js");
      const tag = { package: "activerecord", tsFile: TS_FILE, tsName: rubyName, call: "spawn" };
      await output("call-arg-mismatches.json", { ...argArtifact([]), staleTags: [tag] });
      expect(await lint.gate(false)).toBe(code);
    });

    it(`gates a NEW row on ${rubyName} with exit ${code}`, async () => {
      const lint = await import("../../lib/api-compare/lint-call-args.js");
      await output("call-arg-mismatches.json", argArtifact([rubyName]));
      expect(await lint.gate(false)).toBe(code);
    });

    it(`gates a STALE row on ${rubyName} with exit ${code}`, async () => {
      const lint = await import("../../lib/api-compare/lint-call-args.js");
      const { BASELINE_DIRS, writeSplitBaseline } =
        await import("../../lib/api-compare/lint-call-mismatches.js");
      await writeSplitBaseline([{ ...argRow(rubyName), reason: "reviewed" }], BASELINE_DIRS);
      await output("call-arg-mismatches.json", argArtifact([]));
      expect(await lint.gate(false)).toBe(code);
    });
  }
});

const compatArtifact = (rubyNames: string[]) => ({
  packages: [...PACKAGES],
  mismatches: rubyNames.map((rubyName) => ({
    package: "activesupport",
    tsFile: "inflector/inflections.ts",
    rubyName,
    missing: ["escape → escape|_escape"],
  })),
});

describe("lint-ruby-compat-calls main", () => {
  for (const [rubyName, code] of [
    ["to_regex", 0],
    ["to_s", 1],
  ] as const) {
    it(`gates a NEW row on ${rubyName} with exit ${code}`, async () => {
      const lint = await import("../../lib/api-compare/lint-ruby-compat-calls.js");
      await output("call-mismatches.json", compatArtifact([rubyName]));
      expect(await lint.gate()).toBe(code);
    });

    it(`gates a STALE row on ${rubyName} with exit ${code}`, async () => {
      const lint = await import("../../lib/api-compare/lint-ruby-compat-calls.js");
      const { reverseRows } = await import("../../lib/api-compare/report-ruby-compat.js");
      const { BASELINE_DIRS, writeSplitBaseline } =
        await import("../../lib/api-compare/lint-call-mismatches.js");
      const [{ tsExport: _tsExport, ...row }] = reverseRows(compatArtifact([rubyName]));
      await writeSplitBaseline([{ ...row, reason: "reviewed" }], BASELINE_DIRS);
      await output("call-mismatches.json", compatArtifact([]));
      expect(await lint.gate()).toBe(code);
    });
  }
});

describe("receipt-audit main", () => {
  for (const [tsName, code] of [
    [LEDGERED, undefined],
    [UNLEDGERED, 1],
  ] as const) {
    it(`gates a STALE tag on ${tsName} with exit ${code ?? 0}`, async () => {
      const { main } = await import("../../lib/api-compare/receipt-audit.js");
      vi.stubEnv("API_COMPARE_ALLOW_STALE_BUILD", "1");
      await output("rails-api.json", { packages: {} });
      await output("ts-api.json", { packages: {} });
      await output("call-mismatches.json", {
        staleTags: [{ package: "activerecord", tsFile: TS_FILE, tsName, call: "spawn" }],
      });
      await output("call-arg-mismatches.json", {});
      const before = process.exitCode;
      try {
        await main(["--gate"]);
        expect(process.exitCode ?? 0).toBe(code ?? 0);
      } finally {
        process.exitCode = before;
      }
    });
  }
});

describe("lint-bump-ledger main", { timeout: 30_000 }, () => {
  const LEDGER = "vendor/rails/bump-ledger/pairs/activerecord.json";
  const ledgerRow = (rubyName: string) => ({
    package: "activerecord",
    rubyFile: RUBY_FILE,
    rubyName,
    kind: "drift",
    from: "v8.0.2",
    to: "v8.0.5",
  });
  const git = async (...args: string[]) =>
    await promisify(execFile)(
      "git",
      [
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { cwd: root.dir },
    );
  const commit = async (message: string) => {
    await git("add", "-A");
    await git("commit", "-q", "--allow-empty", "-m", message);
  };

  async function mergeCheckout(prRows: string[]): Promise<void> {
    await writeJson("vendor/sources.lock.json", { sources: { rails: { ref: "v8.0.5" } } });
    await writeJson(
      "packages/activerecord/parity/body-pins.json",
      [LEDGERED, UNLEDGERED].map((rubyName) => ({
        package: "activerecord",
        rubyFile: RUBY_FILE,
        rubyName,
        digest: "old",
      })),
    );
    await fs.rm(path.join(root.dir, "vendor/rails/bump-ledger/pairs/activesupport.json"));
    await writeJson(LEDGER, [ledgerRow(LEDGERED)]);
    await git("init", "-q", "-b", "main");
    await commit("fork");
    await git("checkout", "-q", "-b", "pr");
    await writeJson(LEDGER, prRows.map(ledgerRow));
    await commit("pr");
    await git("checkout", "-q", "main");
    await writeJson(LEDGER, []);
    await commit("burndown");
    await git("merge", "-q", "--no-ff", "-s", "ours", "-m", "merge", "pr");
    await writeJson(LEDGER, prRows.filter((name) => name !== LEDGERED).map(ledgerRow));
    await git("add", "-A");
    await git("commit", "-q", "--amend", "--allow-empty", "--no-edit");
  }

  it("does not blame the PR for a row main deleted after the fork", async () => {
    const { main } = await import("../../lib/api-compare/lint-bump-ledger.js");
    await mergeCheckout([LEDGERED]);
    expect(await main([])).toBe(0);
  });

  it("reds a row the PR adds without moving the source's ref", async () => {
    const { main } = await import("../../lib/api-compare/lint-bump-ledger.js");
    await mergeCheckout([LEDGERED, UNLEDGERED]);
    expect(await main([])).toBe(1);
    expect(vi.mocked(console.error).mock.calls.join()).toMatch(/1 problem row[^]*added .*:order/);
  });
});
