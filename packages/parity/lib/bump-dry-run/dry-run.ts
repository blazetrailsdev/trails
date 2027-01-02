#!/usr/bin/env -S pnpm exec tsx
/**
 * `pnpm parity:bump:dry-run --source <name> --ref <tag>` (RFC 0191 § 2, § 7):
 * every gating step of ci.yml's `rails-comparison` job, run against a
 * candidate ref fetched beside the active version, without moving it.
 *
 * 1. Fetch the candidate (`vendor:fetch --ref`'s `fetchCandidate`).
 * 2. Active pass: `parity:api`, Ruby tests, then every step, against the
 *    active manifests; the outputs are kept as `active/`.
 * 3. Extract the candidate's Ruby API (`parity:api:drift`'s extraction) and
 *    tests, merge the source's packages over the active manifests, and run
 *    every step again; the outputs are kept as `candidate/`. Each gating lint
 *    runs with `--no-regen`, so nothing rewrites the merged manifest. First
 *    `parity:api:inlined:fix` re-cites every `@inlinedFrom` tag at the
 *    candidate's spans, as the flip PR will, and the build and TS API are
 *    refreshed, so `compare.ts` reads the candidate bodies.
 * 4. Restore the active outputs and every tracked file from HEAD, rebuild, and
 *    refuse a run that left any tracked file changed. The run needs a clean
 *    tracked tree to start.
 *    The candidate is then re-run through `LEDGERED_STEPS` with the seed
 *    written as the source's ledger, as the flip PR will carry it.
 * 5. Write the versioned JSON report to vendor/<source>/bump-ledger/reports/
 *    for the flip PR to commit (`report.ts`), the ledger seed, the attribution of every new gate row and RFC
 *    § 2's tables to packages/parity/lib/output/bump-dry-run/<source>@<ref>/.
 *
 * `vendor/` and `packages/parity/lib/api-compare` resolve as CommonJS while
 * `packages/parity/lib` is ESM, so their modules are loaded by dynamic import, as
 * `packages/parity/lib/pipeline/schema/ruby/build-gemfile.ts` does.
 *
 * Hard rules: no node:* imports; process.* only in the entry guard.
 */

import { execFile } from "child_process";
import * as fs from "fs/promises";
import * as path from "path";
import { pathToFileURL } from "url";
import { promisify } from "util";

import {
  attribute,
  gateRows,
  mergeManifest,
  mismatchAxes,
  newRows,
  pairKey,
  pairSeed,
  unpinnedSeed,
  signatureSeed,
  suspendedTests,
  table,
  testDelta,
  testSeed,
  skeletonThrowRows,
  type GateRow,
  type ApiConstants,
  type HashRecord,
  type PairKey,
  type PairSeedRow,
  type RubyTestManifest,
} from "./ledger.js";
import {
  reportsDir,
  REPORT_VERSION,
  reportFileName,
  seedCounts,
  type BumpReport,
} from "./report.js";
import {
  ATTRIBUTED_ARTIFACTS,
  CITATION_FIX,
  LEDGERED_STEPS,
  NOT_EXERCISED,
  STEPS,
  TSX,
  citationPattern,
  commandFailed,
  offLedgerReds,
  parseArgs,
} from "./steps.js";
import {
  SIGNATURE_ARTIFACTS,
  loadLedgerSource,
  saveLedger,
  saveTestLedger,
  testLedgerPath,
} from "../api-compare/bump-ledger.js";
import { outputDir } from "../output-dir.js";
import { ROOT_DIR as ROOT } from "../root.js";

export const description =
  "dry-run a vendored source bump: every gate against the new upstream tree";

/** Every parameter-name, block-parameter and arity row of an api output directory. */
async function signatureRows(dir: string): Promise<PairKey[]> {
  const rows: PairKey[] = [];
  for (const f of SIGNATURE_ARTIFACTS) {
    const a = await readJson<{ mismatches: PairKey[] }>(path.join(dir, f)).catch(() => null);
    rows.push(...(a?.mismatches ?? []));
  }
  return rows;
}

async function axesOf(rel: string): Promise<Map<string, Set<string>>> {
  return mismatchAxes((await readJson<{ results?: [] }>(rel)).results ?? []);
}

/** `<package> <rubyFile>` → the file's missing descriptions, for each file with a TS twin. */
async function missingOf(rel: string): Promise<Map<string, Set<string>>> {
  const m = new Map<string, Set<string>>();
  for (const r of (await readJson<ConventionComparison>(rel)).results ?? []) {
    for (const f of r.files ?? [])
      if (f.tsFileExists) m.set(`${r.package} ${f.rubyFile}`, new Set(f.missingTests ?? []));
  }
  return m;
}

const { fetchCandidate } = await import("../vendor-fetch.js");
const {
  SOURCES,
  targetLibPaths,
  testExtraPathsManifest,
  testPathsManifest,
  VENDOR_DIR,
  vendoredRoot,
} = await import("../vendored.js");
const { extractTargetApi } = await import("../api-compare/drift.js");
const { compareArms } = await import("../api-compare/report-arms.js");
const { buildReport, loadConcernHooks } = await import("../api-compare/extra-surface.js");
const { loadManifest } = await import("../api-compare/body-pins.js");
const { rubyFileToTs, rubyMethodToTs } = await import("../conventions.js");
const { normTestPath } = await import("../test-compare/compare.js");
const { unresolvedLockCitations } = await import("../vendor-lock-citations.js");

type Env = Record<string, string | undefined>;
const run = promisify(execFile);

const API_OUT = outputDir("api-compare");
const TEST_OUT = outputDir("test-compare");

/** Read only to size the test seed; not a gate. */
const MISSING_REPORT = [
  ...TSX,
  "packages/parity/lib/test-compare/compare.ts",
  "--missing",
  "--json",
];

interface ConventionComparison {
  results?: {
    package: string;
    files?: { rubyFile: string; tsFileExists: boolean; missingTests?: string[] }[];
  }[];
}

interface ApiComparison {
  results: { package: string; matched: number; totalMethods: number }[];
}

const cols = (header: string) => header.split("|");

interface StepResult {
  name: string;
  status: "green" | "red";
  summary: string;
}

async function sh(cmd: string, args: string[], env: Env, cwd = ROOT) {
  try {
    const { stdout, stderr } = await run(cmd, args, { cwd, env, maxBuffer: 512 * 1024 * 1024 });
    return { code: 0, out: stdout + stderr, stdout, stderr };
  } catch (e) {
    const err = e as { code?: number; stdout?: string; stderr?: string };
    return {
      code: typeof err.code === "number" ? err.code : 1,
      out: (err.stdout ?? "") + (err.stderr ?? ""),
      stdout: err.stdout ?? "",
      stderr: err.stderr ?? "",
    };
  }
}

/**
 * `sh`, throwing on an exit outside `ok`, and on a stack trace or a gate's
 * refusal even when its exit is in `ok` (`commandFailed`).
 */
async function must(cmd: string, args: string[], env: Env, cwd = ROOT, ok = [0]) {
  const result = await sh(cmd, args, env, cwd);
  if (commandFailed(result, ok)) {
    throw new Error(`[bump] ${cmd} ${args.join(" ")} failed (${result.code}):\n${result.out}`);
  }
  return result;
}

function summarize(out: string): string {
  const lines = out
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/DeprecationWarning|trace-deprecation|^at /.test(l));
  const counted = lines.filter(
    (l) => /\d/.test(l) && /OK|DRIFT|STALE|new|grow|exceed|mismatch|row|fail|error/i.test(l),
  );
  return (counted.length > 0 ? counted.slice(0, 4) : lines.slice(-2)).join(" / ").slice(0, 400);
}

/** Runs each step and keeps its whole output under `<outDir>/steps/<label>/`. */
async function runSteps(
  env: Env,
  label: string,
  outDir: string,
  steps = STEPS,
  missingReport = true,
): Promise<StepResult[]> {
  const results: StepResult[] = [];
  const logDir = path.join(outDir, "steps", label);
  await fs.mkdir(logDir, { recursive: true });
  for (const step of steps) {
    const { code, out, stdout, stderr } = await sh("pnpm", step.args, env);
    const log = path.join(logDir, step.name.replace(/\W+/g, "-"));
    await fs.writeFile(`${log}.log`, out);
    await fs.writeFile(`${log}.stdout.log`, stdout);
    await fs.writeFile(`${log}.stderr.log`, stderr);
    const result: StepResult = {
      name: step.name,
      status: code === 0 ? "green" : "red",
      summary: summarize(out),
    };
    console.log(`[bump:${label}] ${result.status.padEnd(5)} ${step.name}: ${result.summary}`);
    results.push(result);
  }
  if (missingReport) await sh("pnpm", MISSING_REPORT, env);
  return results;
}

/** A manifest directory's extra-surface names and its `internal` names. */
async function surfaceRows(dir: string): Promise<{ extras: GateRow[]; internal: GateRow[] }> {
  const ruby = await readJson<Parameters<typeof buildReport>[0]>(path.join(dir, "rails-api.json"));
  const ts = await readJson<Parameters<typeof buildReport>[1]>(path.join(dir, "ts-api.json"));
  const report = buildReport(ruby, ts, {
    filterPkg: null,
    excludeGlobs: [],
    novelOnly: false,
    topN: Infinity,
    concernHooks: await loadConcernHooks(ruby, null),
  });
  const extras = report.topN.flatMap((f) =>
    f.extras.map((e) => ({ package: f.package, tsFile: f.tsFile, tsName: e.name, kind: e.kind })),
  );
  const internal = report.packages.flatMap((p) =>
    p.internalFiles.flatMap((f) =>
      f.names.map((tsName) => ({ package: p.package, tsFile: f.tsFile, tsName })),
    ),
  );
  return { extras, internal };
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await fs.readFile(file, "utf8")) as T;
}

async function snapshot(into: string): Promise<void> {
  for (const [dir, sub] of [
    [API_OUT, "api"],
    [TEST_OUT, "test"],
  ] as const) {
    await fs.mkdir(path.join(into, sub), { recursive: true });
    for (const f of await fs.readdir(dir)) {
      if (f.endsWith(".json") && !f.includes("@"))
        await fs.copyFile(path.join(dir, f), path.join(into, sub, f));
    }
  }
}

async function restore(from: string): Promise<void> {
  for (const [dir, sub] of [
    [API_OUT, "api"],
    [TEST_OUT, "test"],
  ] as const) {
    for (const f of await fs.readdir(path.join(from, sub)))
      await fs.copyFile(path.join(from, sub, f), path.join(dir, f));
  }
}

/** Every tracked path that differs from HEAD, a rename read as its two halves. */
async function trackedDiff(env: Env): Promise<string[]> {
  const { out } = await must("git", ["diff", "--name-only", "-z", "--no-renames", "HEAD"], env);
  return out.split("\0").filter(Boolean);
}

/** `git diff --no-index --numstat` between the two trees at `rel`. */
async function numstat(a: string, b: string, rel: string, env: Env) {
  const { out } = await sh(
    "git",
    ["diff", "--no-index", "-M", "--numstat", path.join(a, rel), path.join(b, rel)],
    env,
  );
  const rows = out.split("\n").filter((l) => /^\d+\t\d+\t/.test(l));
  const files = rows.map((r) => r.split("\t")[2]);
  return {
    files,
    added: rows.reduce((n, r) => n + Number(r.split("\t")[0]), 0),
    removed: rows.reduce((n, r) => n + Number(r.split("\t")[1]), 0),
  };
}

function schemaFacts(text: string): Set<string> {
  const facts = new Set<string>();
  let table = "";
  for (const line of text.split("\n")) {
    const t = /create_table\s+:?"?(\w+)/.exec(line);
    if (t) facts.add((table = t[1]));
    const c = /^\s*t\.(\w+)\s+:?"?(\w+)/.exec(line);
    if (c && table) facts.add(`${table}.${c[2]}`);
  }
  return facts;
}

async function schemaParity(active: string, candidate: string, ref: string, env: Env) {
  const rel = "activerecord/test/schema";
  const version = (await fs.readFile(path.join(candidate, "RAILS_VERSION"), "utf8")).trim();
  const gemfile = /^v\d/.test(ref) && version === ref.slice(1);
  const delta: string[] = [];
  const { files } = await numstat(active, candidate, rel, env);
  for (const f of files) {
    const name = path.basename(f.replace(/.*=> /, "").replace(/[{}]/g, ""));
    const read = (root: string) =>
      fs.readFile(path.join(root, rel, name), "utf8").catch(() => null);
    const [before, after] = [await read(active), await read(candidate)];
    if (before === null) delta.push(`${name} (new file)`);
    if (before === null || after === null) continue;
    const old = schemaFacts(before);
    for (const fact of schemaFacts(after)) if (!old.has(fact)) delta.push(fact);
  }
  return { gemfile, gemVersion: version, delta };
}

export async function main(argv: string[], env: Env = process.env): Promise<number> {
  const { source: sourceName, ref } = parseArgs(argv);
  const source = SOURCES.find((s) => s.name === sourceName);
  if (!source || !ref) {
    console.error("usage: pnpm parity:bump:dry-run --source <name> --ref <tag>");
    return 2;
  }
  const fromRef = source.origin.ref;
  const outDir = path.join(
    ROOT,
    "packages/parity/lib/output/bump-dry-run",
    `${source.name}@${ref}`,
  );
  const childEnv: Env = { ...env, API_COMPARE_SKIP_REGEN: "1" };
  const activeRoot = vendoredRoot(source.name);
  const candidateRoot = await fetchCandidate(source, ref, {
    refresh: false,
    versionsDir: path.join(VENDOR_DIR, source.name),
  });
  const packages = Object.keys(targetLibPaths(source, candidateRoot).libPaths);
  if ((await trackedDiff(env)).length > 0) {
    console.error(
      "[bump] the tracked tree must be clean: the run restores what it rewrites from HEAD",
    );
    return 2;
  }

  console.log("[bump] active pass: parity:api --calls");
  await must("pnpm", ["parity:api", "--calls"], env);
  const testPaths = testPathsManifest();
  await must(
    "ruby",
    ["extract-ruby-tests.rb"],
    {
      ...env,
      TEST_PATHS_JSON: JSON.stringify(testPaths),
      TEST_EXTRA_PATHS_JSON: JSON.stringify(testExtraPathsManifest()),
    },
    path.join(ROOT, "packages/parity/lib/test-compare"),
  );
  const activeSteps = await runSteps(childEnv, "active", outDir);
  await snapshot(path.join(outDir, "active"));

  let candidateSteps: StepResult[];
  let ledgeredSteps: StepResult[];
  const ledgerRoot = path.join(ROOT, "vendor");
  const priorLedger = await loadLedgerSource(source.name, ledgerRoot);
  const testLedgerFile = testLedgerPath(source.name, ledgerRoot);
  const priorTestLedger = await fs.readFile(testLedgerFile, "utf8").catch(() => null);
  const testRows: ReturnType<typeof testSeed> = [];
  const pairRows: PairSeedRow[] = [];
  const testTable: (string | number)[][] = [];
  let citationRewrites: string[];
  let restoreBuild: boolean;
  try {
    for (const f of await fs.readdir(API_OUT)) {
      if (
        f.endsWith(".json") &&
        !["rails-api.json", "ts-api.json", "inlined-from-pairs.json"].includes(f)
      )
        await fs.rm(path.join(API_OUT, f));
    }
    const candidateApi = await readJson<{ packages: Record<string, unknown> }>(
      await extractTargetApi(candidateRoot, ref, source),
    );
    const activeApi = await readJson<{ packages: Record<string, unknown> }>(
      path.join(outDir, "active/api/rails-api.json"),
    );
    await fs.writeFile(
      path.join(API_OUT, "rails-api.json"),
      JSON.stringify(mergeManifest(activeApi, candidateApi, packages)),
    );
    const candidateTestPaths: Record<string, string> = {};
    const candidateTestExtraPaths: Record<string, string[]> = {};
    for (const pkg of source.packages) {
      if (!pkg.testPath || pkg.compareTests === false) continue;
      candidateTestPaths[pkg.name] = path.join(candidateRoot, pkg.testPath);
      candidateTestExtraPaths[pkg.name] = (pkg.extraTestPaths ?? []).map((extra) =>
        path.join(candidateRoot, extra),
      );
    }
    await fs.rm(path.join(TEST_OUT, "rails-tests.json"));
    await must(
      "ruby",
      ["extract-ruby-tests.rb"],
      {
        ...env,
        TEST_PATHS_JSON: JSON.stringify(candidateTestPaths),
        TEST_EXTRA_PATHS_JSON: JSON.stringify(candidateTestExtraPaths),
      },
      path.join(ROOT, "packages/parity/lib/test-compare"),
    );
    const candidateTests = await readJson<RubyTestManifest>(
      path.join(TEST_OUT, "rails-tests.json"),
    );
    const activeTests = await readJson<RubyTestManifest>(
      path.join(outDir, "active/test/rails-tests.json"),
    );
    await fs.writeFile(
      path.join(TEST_OUT, "rails-tests.json"),
      JSON.stringify(mergeManifest(activeTests, candidateTests, Object.keys(candidateTestPaths))),
    );
    await must("pnpm", CITATION_FIX.args, { ...childEnv, ...CITATION_FIX.env }, ROOT, [0, 1]);
    citationRewrites = await trackedDiff(env);
    await must("pnpm", ["build"], env);
    const extractTs = [...TSX, "packages/parity/lib/api-compare/extract-ts-api.ts"];
    await must("pnpm", extractTs, { ...childEnv, API_COMPARE_FORCE: "1" });
    candidateSteps = await runSteps(
      { ...childEnv, API_COMPARE_BUMP_CANDIDATE: "1" },
      "candidate",
      outDir,
    );
    await snapshot(path.join(outDir, "candidate"));
    const seedPins = (await loadManifest()).filter((p) => packages.includes(p.package));
    const bodySeed = pairSeed(
      seedPins,
      (await readJson<{ hashes: HashRecord[] }>(path.join(API_OUT, "body-hashes.json"))).hashes,
      fromRef,
      ref,
    );
    const candidateSurface = await surfaceRows(path.join(outDir, "candidate/api"));
    pairRows.push(
      ...bodySeed,
      ...signatureSeed(
        await signatureRows(path.join(outDir, "active/api")),
        await signatureRows(path.join(outDir, "candidate/api")),
        bodySeed,
        seedPins,
        fromRef,
        ref,
      ),
      ...unpinnedSeed(
        await readJson<ApiConstants>(path.join(outDir, "active/api/rails-api.json")),
        await readJson<ApiConstants>(path.join(outDir, "candidate/api/rails-api.json")),
        newRows(
          (await surfaceRows(path.join(outDir, "active/api"))).extras,
          candidateSurface.extras,
        ),
        candidateSurface.internal,
        packages,
        rubyFileToTs,
        (rubyName, pkg) => rubyMethodToTs(rubyName, undefined, pkg) ?? [],
        fromRef,
        ref,
      ),
    );
    await saveLedger(source.name, pairRows, ledgerRoot);
    const candidateComparison = path.join(outDir, "candidate/test/convention-comparison.json");
    const missing = await missingOf(candidateComparison);
    const mergedTests = await readJson<RubyTestManifest>(
      path.join(outDir, "candidate/test/rails-tests.json"),
    );
    const activeAxes = await axesOf(path.join(outDir, "active/test/convention-comparison.json"));
    const candidateAxes = await axesOf(candidateComparison);
    for (const pkg of Object.keys(mergedTests.packages).filter((p) => packages.includes(p))) {
      const d = testDelta(activeTests, mergedTests, pkg);
      testRows.push(
        ...suspendedTests(
          testSeed(pkg, d, activeTests, missing, fromRef, ref),
          normTestPath,
          activeAxes,
          candidateAxes,
        ),
      );
      testTable.push([
        pkg,
        d.before,
        d.after,
        d.added,
        d.removed,
        d.changed.length,
        d.moved.length,
      ]);
    }
    await saveTestLedger(source.name, testRows, ledgerRoot);
    ledgeredSteps = await runSteps(
      childEnv,
      "ledgered",
      outDir,
      STEPS.filter((s) => LEDGERED_STEPS.has(s.name)),
      false,
    );
  } finally {
    await saveLedger(source.name, priorLedger, ledgerRoot);
    if (priorTestLedger === null) await fs.rm(testLedgerFile, { force: true });
    else await fs.writeFile(testLedgerFile, priorTestLedger);
    await restore(path.join(outDir, "active"));
    for (const f of await trackedDiff(env)) {
      const { code } = await sh("git", ["checkout", "HEAD", "--", f], env);
      if (code !== 0) await fs.rm(path.join(ROOT, f), { force: true });
    }
    restoreBuild = (await sh("pnpm", ["build"], env)).code === 0;
  }
  const touched = await trackedDiff(env);
  if (!restoreBuild) touched.push("packages/*/dist (the restoring `pnpm build` failed)");

  const a = <T>(f: string) => readJson<T>(path.join(outDir, "active", f));
  const c = <T>(f: string) => readJson<T>(path.join(outDir, "candidate", f));
  const pins = (await loadManifest()).filter((p) => packages.includes(p.package));
  const activeHashes: HashRecord[] = (await a<{ hashes: HashRecord[] }>("api/body-hashes.json"))
    .hashes;
  const candidateHashes: HashRecord[] = (await c<{ hashes: HashRecord[] }>("api/body-hashes.json"))
    .hashes;
  const seed = pairRows;

  const attribution: Record<string, ReturnType<typeof attribute>> = {};
  for (const f of ATTRIBUTED_ARTIFACTS) {
    const [base, cand] = await Promise.all([
      a<unknown>(`api/${f}`).catch(() => null),
      c<unknown>(`api/${f}`).catch(() => null),
    ]);
    if (cand === null) continue;
    const gated = (rows: GateRow[]) =>
      f === "call-skeletons.json" ? skeletonThrowRows(rows, compareArms) : rows;
    const fresh = newRows(gated(gateRows(base)), gated(gateRows(cand))).filter((r) =>
      packages.includes(r.package),
    );
    attribution[f] = attribute(fresh, seed, activeHashes, candidateHashes);
  }
  attribution["extra surface"] = attribute(
    newRows(
      (await surfaceRows(path.join(outDir, "active/api"))).extras,
      (await surfaceRows(path.join(outDir, "candidate/api"))).extras,
    ).filter((r) => packages.includes(r.package)),
    seed,
    activeHashes,
    candidateHashes,
  );
  const residue = Object.entries(attribution).flatMap(([f, rows]) =>
    rows.filter((r) => r.attribution === null).map((r) => ({ artifact: f, ...r.row })),
  );

  const methods = async (rel: string) => {
    const m = new Map<string, string>();
    for (const r of (await readJson<ApiComparison>(path.join(outDir, rel))).results)
      m.set(r.package, `${r.matched}/${r.totalMethods}`);
    return m;
  };
  const [methodsBefore, methodsAfter] = [
    await methods("active/api/api-comparison.json"),
    await methods("candidate/api/api-comparison.json"),
  ];
  const pairTable: (string | number)[][] = [];
  for (const pkg of source.packages.filter((p) => p.compareApi !== false)) {
    const ns = await numstat(activeRoot, candidateRoot, pkg.libPath, env);
    const mine = seed.filter((s) => s.package === pkg.name);
    const unpinned = candidateHashes.filter(
      (h) =>
        h.package === pkg.name &&
        !pins.some((p) => pairKey(p) === pairKey(h)) &&
        activeHashes.some((x) => pairKey(x) === pairKey(h) && x.digest !== h.digest),
    );
    const kinds = ["drift", "removed"].map((k) => mine.filter((s) => s.kind === k).length);
    const files = new Set(mine.map((s) => s.rubyFile)).size;
    const [before, after] = [methodsBefore, methodsAfter].map((m) => m.get(pkg.name) ?? "");
    pairTable.push([
      pkg.name,
      ns.files.length,
      ns.added,
      ns.removed,
      ...kinds,
      files,
      unpinned.length,
      before,
      after,
    ]);
  }

  const changedUnder = async (rel: string) =>
    (await numstat(activeRoot, candidateRoot, rel, env)).files.length;
  const tagRe = citationPattern(source.name);
  const { out: tags } = await sh("git", ["grep", "-h", "-o", "-E", tagRe, "--", "packages"], env);
  const changedLib = new Set<string>();
  for (const pkg of source.packages)
    for (const f of (await numstat(activeRoot, candidateRoot, pkg.libPath, env)).files)
      changedLib.add(f.slice(f.indexOf(pkg.libPath)));
  const inlinedStale = tags
    .split("\n")
    .filter((t) => [...changedLib].some((f) => t.endsWith(f))).length;
  const schema =
    source.name === "rails" ? await schemaParity(activeRoot, candidateRoot, ref, env) : null;
  const staleLockCitations =
    source.name === "rails"
      ? unresolvedLockCitations(
          "vendor/sources.ts",
          await fs.readFile(path.join(ROOT, "vendor/sources.ts"), "utf8"),
          await fs.readFile(path.join(candidateRoot, "Gemfile.lock"), "utf8"),
        ).length
      : null;
  const predicted: Record<string, string> = {
    calls: `${attribution["call-mismatches.json"]?.length ?? 0} new call-mismatch rows`,
    methodOrder: `${pairTable.filter((r) => ["arel", "activemodel"].includes(String(r[0]))).reduce((n, r) => n + Number(r[1]), 0)} arel/activemodel lib files change`,
    testNames: `${await changedUnder("actionview/test")} actionview + ${await changedUnder("activerecord/test/cases/arel")} arel test files change`,
    arTests: `${await changedUnder("activerecord/test/cases")} activerecord test files change`,
    errorManifest: `${changedLib.size} lib files change`,
    fixtures: `${await changedUnder("activerecord/test/fixtures")} fixture files change`,
    models: `${await changedUnder("activerecord/test/models")} model files change`,
    lockCitations:
      staleLockCitations === null
        ? "n/a"
        : `${staleLockCitations} Gemfile.lock citations in vendor/sources.ts go stale`,
    schema: schema
      ? `Gemfile ${schema.gemfile ? "generatable" : "NOT generatable"} (activerecord ${schema.gemVersion}); schema delta: ${schema.delta.join(", ") || "none"}`
      : "n/a",
  };
  const notExercised = NOT_EXERCISED.map((s) => [
    s.name,
    s.reason,
    s.predictor === undefined ? "independent of the ref" : predicted[s.predictor],
  ]);

  const ledgeredOf = new Map(ledgeredSteps.map((r) => [r.name, r]));
  const gates: BumpReport["gates"] = STEPS.map((s, i) => {
    const l = ledgeredOf.get(s.name);
    return {
      gate: s.name,
      active: activeSteps[i].status,
      candidate: candidateSteps[i].status,
      ledgered: l?.status ?? null,
      summary: candidateSteps[i].summary,
      ledgeredSummary: l?.summary ?? null,
    };
  });
  const offLedger = await Promise.all(
    ledgeredSteps
      .filter((r) => r.status === "red")
      .map(async (r) => {
        const log = path.join(outDir, "steps", "ledgered", r.name.replace(/\W+/g, "-"));
        const read = (f: string) => fs.readFile(f, "utf8");
        return {
          step: r.name,
          ...offLedgerReds(
            r.name,
            await read(`${log}.stdout.log`),
            await read(`${log}.stderr.log`),
          ),
        };
      }),
  );
  const unaccountedReds = offLedger.reduce((n, s) => n + s.unaccounted.length, 0);
  const testsOf = new Map(testTable.map((r) => [String(r[0]), r.slice(1).map(Number)]));
  const revParse = async (cwd: string) =>
    (await sh("git", ["rev-parse", "HEAD"], env, cwd)).out.trim() || null;
  const lock = await readJson<{ sources: Record<string, { sha?: string }> }>(
    path.join(ROOT, "vendor/sources.lock.json"),
  );
  const json: BumpReport = {
    version: REPORT_VERSION,
    method: "dry-run",
    date: new Date().toISOString().slice(0, 10),
    source: source.name,
    from: { ref: fromRef, sha: lock.sources[source.name]?.sha ?? null },
    to: { ref, sha: await revParse(candidateRoot) },
    trailsCommit: await revParse(ROOT),
    packages: pairTable.map(
      ([pkg, files, plus, minus, drift, stale, rubyFiles, unpinned, b, a]) => {
        const t = testsOf.get(String(pkg));
        return {
          package: String(pkg),
          filesChanged: Number(files),
          linesAdded: Number(plus),
          linesRemoved: Number(minus),
          pinsDrift: Number(drift),
          pinsStale: Number(stale),
          rubyFiles: Number(rubyFiles),
          unpinnedChanged: Number(unpinned),
          methodsBefore: String(b) || null,
          methodsAfter: String(a) || null,
          testsBefore: t?.[0] ?? null,
          testsAfter: t?.[1] ?? null,
          testsAdded: t?.[2] ?? null,
          testsRemoved: t?.[3] ?? null,
          testsChanged: t?.[4] ?? null,
          testsMoved: t?.[5] ?? null,
        };
      },
    ),
    gates,
    seed: seedCounts([...seed, ...testRows]),
  };

  const report = [
    `# Bump dry run: ${source.name} ${fromRef} → ${ref}`,
    "",
    touched.length === 0
      ? "Tracked files byte-identical after the run."
      : `**Tracked files changed by the run (restored where clean before):** ${touched.join(", ")}`,
    "",
    "## Gates",
    table(
      [
        "Step",
        "Active",
        "Candidate",
        "Candidate, seed ledgered",
        "Candidate counts",
        "Ledgered counts",
      ],
      gates.map((g) => [
        g.gate,
        g.active ?? "",
        g.candidate,
        g.ledgered ?? "n/a",
        g.summary.replaceAll("|", "\\|"),
        (g.ledgeredSummary ?? "").replaceAll("|", "\\|"),
      ]),
    ),
    "",
    `Inlined-from citation spans: exercised — \`parity:api:inlined:fix\` re-cited ${citationRewrites.length} file(s) (${inlinedStale} tags cite a changed file), restored afterwards.`,
    "",
    "## Not exercised",
    table(["Step", "Why", "Upstream count that predicts it"], notExercised),
    "",
    "## Ruby source and body pins",
    table(
      cols(
        "Package|Files changed|+lines|-lines|Pins DRIFT|Pins STALE|Ruby files with either|Unpinned pairs that change|Methods before|Methods after",
      ),
      pairTable,
    ),
    "",
    "## Tests",
    table(
      cols(`Package|Tests ${fromRef}|Tests ${ref}|Added|Removed|Changed in place|Moved`),
      testTable,
    ),
    "",
    `## Ledger seed: ${seed.length} pair rows (${seed.filter((s) => s.kind === "drift").length} drift, ${seed.filter((s) => s.kind === "removed").length} removed), ${testRows.length} test rows`,
    "",
    "## Attribution of new gate rows",
    table(
      ["Artifact", "New rows", "drift", "removed", "unpinned changed", "file seed", "unattributed"],
      Object.entries(attribution).map(([f, rows]) => [
        f,
        rows.length,
        ...(["drift", "removed", "unpinnedChanged", "fileSeed", null] as const).map(
          (k) => rows.filter((r) => r.attribution === k).length,
        ),
      ]),
    ),
    "",
    ...residue.map(
      (r) =>
        `- unattributed: ${r.artifact} ${r.package} ${r.tsFile} ${r.rubyName ?? r.tsName ?? ""}`,
    ),
    "",
    "## Rows on a pair the ledger does not hold (the flip PR fixes these)",
    "",
    ...Object.entries(attribution).flatMap(([f, rows]) =>
      rows
        .filter((r) => r.attribution === "unpinnedChanged")
        .map((r) => `- ${f} ${r.row.package} ${r.row.tsFile} ${r.row.rubyName ?? ""}`),
    ),
    "",
    offLedger.length === 0
      ? "Ledgered pass: green."
      : unaccountedReds === 0
        ? "**Ledgered pass: every red is a listed flip fix.**"
        : `**Ledgered pass: ${unaccountedReds} line(s) of red output nothing accounts for.**`,
    ...offLedger.flatMap((s) => [
      "",
      `### ${s.step}`,
      ...s.listed.map((r) => `- ${r.line.replaceAll("|", "\\|")} — fix: ${r.fix}`),
      ...s.unaccounted.map((l) => `- UNACCOUNTED: ${l.replaceAll("|", "\\|")}`),
    ]),
  ].join("\n");
  const ledger = { source: source.name, from: fromRef, to: ref, pairs: seed, tests: testRows };
  await fs.writeFile(path.join(outDir, "ledger-seed.json"), JSON.stringify(ledger, null, 2) + "\n");
  await fs.writeFile(path.join(outDir, "report.md"), report + "\n");
  const reportFile = path.join(ROOT, reportsDir(json.source), reportFileName(json));
  await fs.mkdir(path.dirname(reportFile), { recursive: true });
  await fs.writeFile(reportFile, JSON.stringify(json, null, 2) + "\n");
  console.log(`\n${report}\n\n[bump] written to ${outDir}`);
  return touched.length === 0 ? 0 : 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2), process.env).then(
    (code) => (process.exitCode = code),
    (err) => {
      console.error(err instanceof Error ? err.stack : err);
      process.exitCode = 1;
    },
  );
}
