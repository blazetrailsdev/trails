/**
 * `parity stats`: writes `parity-stats.v1.json` to `outputDirs.comparison`, the
 * figures the stats sync keeps and what the run that measured them covered.
 * `parity-stats.v1.schema.json` pins the shape.
 *
 * It reads what the comparison left, so it runs after it. With `--scoped` it reads
 * the output directory of each `parity comparison --package <unit>`, and leaves the
 * bump ledger out, whose gate runs on the whole repository only.
 *
 * `coverage.packages` and `coverage.excluded` name workspace packages by directory
 * (`actionpack`); a gate names the units it compares (`actiondispatch`).
 *
 * Hard rules: no node:* imports, no process.*, async fs only.
 */
import { execFile } from "child_process";
import { createHash } from "crypto";
import * as fs from "fs/promises";
import * as path from "path";
import { promisify } from "util";
import { PACKAGES } from "./api-compare/config.js";
import { loadLedgers, type LedgerRow } from "./api-compare/bump-ledger.js";
import { scopedOutputDir } from "./comparison.js";
import { configOutputDir, packageDir, type ParityPackage } from "./config.js";
import { outputDir } from "./output-dir.js";
import { ROOT_DIR, parityConfig } from "./root.js";
import type { ContractValues } from "./sync-stats/contract-values.js";
import { SOURCES, testPathsManifest } from "./vendored.js";

export const description =
  "write parity-stats.v1.json, the figures the stats sync keeps and their coverage (--scoped)";

export const OUTPUT_PATH = path.join(
  configOutputDir(parityConfig, ROOT_DIR, "comparison"),
  "parity-stats.v1.json",
);

type Values<K extends keyof ContractValues> = ContractValues[K];

/** Each gate's figures, under the name of the command that prints them. */
export interface Gates {
  "parity:api": { packages: Values<"api"> };
  /** The same figures: `compare.ts` measures private methods with and without `--privates`. */
  "parity:api:privates": { packages: Values<"privates"> };
  "parity:api:calls": { total: Values<"calls"> };
  "parity:api:calls:args": { total: Values<"callArgs"> };
  "parity:test": { packages: Values<"tests"> };
  "parity:api:pins:ledger"?: { rows: Values<"ledger"> };
}

export type ExclusionReason = "not-enrolled" | "out-of-scope" | "ts-only" | "exempt";

export interface GateCoverage {
  packages: string[];
  /** The `vendor/sources.ts` field that enrolls a unit, or `sources` for being named there at all. */
  enrollment: "compareApi" | "compareTests" | "sources";
  /** The SHA-256 of the sorted names of every unit the enrollment holds, one a line. */
  enrollmentHash: string;
}

export interface ParityStats {
  version: 1;
  sha: string;
  coverage: {
    scope: "full" | "scoped" | "changed";
    packages: string[];
    excluded: { package: string; reason: ExclusionReason }[];
    gates: Record<string, GateCoverage>;
  };
  gates: Gates;
}

interface Calls {
  compared: number;
  mismatched: number;
}

/** The output files one comparison wrote. `tests` is null for a unit with no Ruby tests. */
export interface Outputs {
  api: {
    scopedTo?: string | null;
    results: { package: string; matched: number; totalMethods: number; percent: number }[];
  };
  calls: Calls;
  callArgs: Calls;
  tests: {
    scopedTo?: string | null;
    results: {
      package: string;
      totalRubyTests: number;
      totalMatched: number;
      totalMatchedSkipped: number;
      totalMatchedPermanent: number;
      percent: number;
      tsMapped: number;
      rubyFiles: number;
      totalMisplaced: number;
      totalAssertionMismatch: number;
      totalKindMismatch: number;
    }[];
  } | null;
}

function callTotal(calls: readonly Calls[]): Values<"calls"> {
  const total = calls.reduce((n, c) => n + c.compared, 0);
  const mismatched = calls.reduce((n, c) => n + c.mismatched, 0);
  const matched = total - mismatched;
  if (total <= 0) return null;
  return { matched, total, percent: Math.round((matched / total) * 1000) / 10, mismatched };
}

/** The rows of each of `sources`, counted by package and kind; one `none` row for a source with none. */
export function ledgerStats(
  sources: readonly string[],
  ledgers: ReadonlyMap<string, readonly Pick<LedgerRow, "package" | "kind">[]>,
): Values<"ledger"> {
  return sources.flatMap((source) => {
    const rows = ledgers.get(source) ?? [];
    if (rows.length === 0) return [{ source, package: "all", kind: "none", rows: 0 }];
    const cells = new Map<string, Values<"ledger">[number]>();
    for (const { package: name, kind } of rows) {
      const cell = cells.get(`${name}:${kind}`) ?? { source, package: name, kind, rows: 0 };
      cells.set(`${name}:${kind}`, { ...cell, rows: cell.rows + 1 });
    }
    return [...cells].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, cell]) => cell);
  });
}

/** The figures of `runs`, as the sync parses them out of the log of the same runs. */
export function gatesOf(runs: readonly Outputs[], ledger?: Values<"ledger">): Gates {
  const api = Object.fromEntries(
    runs
      .flatMap((run) => run.api.results)
      .map(({ package: name, matched, totalMethods: total, percent }) => [
        name,
        { matched, total, percent, misplaced: 0, missing: total - matched },
      ]),
  );
  const tests = Object.fromEntries(
    runs
      .flatMap((run) => run.tests?.results ?? [])
      .map((r) => [
        r.package,
        {
          matched: r.totalMatched - r.totalMatchedSkipped,
          total: r.totalRubyTests - r.totalMatchedPermanent,
          percent: r.percent,
          skipped: r.totalMatchedSkipped,
          filesMapped: r.tsMapped,
          filesTotal: r.rubyFiles,
          misplaced: r.totalMisplaced,
          assertionCountMismatch: r.totalAssertionMismatch,
          assertionKindMismatch: r.totalKindMismatch,
        },
      ]),
  );
  return {
    "parity:api": { packages: api },
    "parity:api:privates": { packages: api },
    "parity:api:calls": { total: callTotal(runs.map((run) => run.calls)) },
    "parity:api:calls:args": { total: callTotal(runs.map((run) => run.callArgs)) },
    "parity:test": { packages: tests },
    ...(ledger && { "parity:api:pins:ledger": { rows: ledger } }),
  };
}

/** The units each enrollment holds. */
export type Enrollments = Record<GateCoverage["enrollment"], readonly string[]>;

const ENROLLMENTS: Enrollments = {
  compareApi: PACKAGES,
  compareTests: Object.keys(testPathsManifest()),
  sources: SOURCES.flatMap((source) => source.packages.map((p) => p.name)),
};

/** What `gates` cover of `workspace`, the root-relative directories of its packages. */
export function coverageOf(
  gates: Gates,
  scope: ParityStats["coverage"]["scope"],
  workspace: readonly string[],
  units: readonly ParityPackage[] = parityConfig.packages,
  enrollments: Enrollments = ENROLLMENTS,
): ParityStats["coverage"] {
  const api = Object.keys(gates["parity:api"].packages).sort();
  const tests = Object.keys(gates["parity:test"].packages).sort();
  const gate = (enrollment: GateCoverage["enrollment"], packages: readonly string[]) => ({
    packages: [...packages],
    enrollment,
    enrollmentHash: createHash("sha256")
      .update([...enrollments[enrollment]].sort().join("\n"))
      .digest("hex"),
  });
  const packages: string[] = [];
  const excluded: ParityStats["coverage"]["excluded"] = [];
  for (const dir of [...workspace].sort()) {
    const own = units.filter((unit) => packageDir(unit) === dir).map((unit) => unit.name);
    const inAny = (...lists: (readonly string[])[]) =>
      own.some((unit) => lists.some((list) => list.includes(unit)));
    const name = path.posix.basename(dir);
    if (inAny(api, tests)) packages.push(name);
    else if (own.length === 0) excluded.push({ package: name, reason: "not-enrolled" });
    else if (inAny(enrollments.compareApi, enrollments.compareTests))
      excluded.push({ package: name, reason: "out-of-scope" });
    else
      excluded.push({ package: name, reason: inAny(enrollments.sources) ? "exempt" : "ts-only" });
  }
  return {
    scope,
    packages,
    excluded,
    gates: {
      "parity:api": gate("compareApi", api),
      "parity:api:privates": gate("compareApi", api),
      "parity:api:calls": gate("compareApi", api),
      "parity:api:calls:args": gate("compareApi", api),
      "parity:test": gate("compareTests", tests),
      ...(gates["parity:api:pins:ledger"] && {
        "parity:api:pins:ledger": gate("sources", [...enrollments.sources].sort()),
      }),
    },
  };
}

/** The root-relative directory of every package `pnpm-workspace.yaml` names. */
export async function workspacePackages(root = ROOT_DIR): Promise<string[]> {
  const text = await fs.readFile(path.join(root, "pnpm-workspace.yaml"), "utf-8");
  const globs = [...text.matchAll(/^ {2}- "([^"]+)"$/gm)].map((m) => `${m[1]}/package.json`);
  const dirs: string[] = [];
  for await (const file of fs.glob(globs, { cwd: root }))
    dirs.push(path.dirname(file).split(path.sep).join("/"));
  return dirs.sort();
}

const readJson = async <T>(file: string): Promise<T> =>
  JSON.parse(await fs.readFile(file, "utf-8")) as T;

/** The outputs under `api` and `test`, which a run of `unit`, or of every unit for null, wrote. */
async function readOutputs(api: string, test: string, unit: string | null): Promise<Outputs> {
  const tested = unit === null || ENROLLMENTS.compareTests.includes(unit);
  const outputs: Outputs = {
    api: await readJson(path.join(api, "api-comparison.json")),
    calls: await readJson(path.join(api, "call-mismatches.json")),
    callArgs: await readJson(path.join(api, "call-arg-mismatches.json")),
    tests: tested ? await readJson(path.join(test, "convention-comparison.json")) : null,
  };
  for (const output of [outputs.api, outputs.tests])
    if (output !== null && (output.scopedTo ?? null) !== unit)
      throw new Error(
        `parity stats: an output is of ${output.scopedTo ?? "every package"}, not ${unit ?? "every package"}`,
      );
  return outputs;
}

async function readRuns(scoped: boolean): Promise<Outputs[]> {
  if (!scoped)
    return [await readOutputs(outputDir("api-compare"), outputDir("test-compare"), null)];
  const ran = await fs.readdir(path.dirname(scopedOutputDir("unit"))).catch((): string[] => []);
  return Promise.all(
    PACKAGES.filter((unit) => ran.includes(unit)).map((unit) => {
      const dir = scopedOutputDir(unit);
      return readOutputs(path.join(dir, "api-compare"), path.join(dir, "test-compare"), unit);
    }),
  );
}

export async function main(argv: readonly string[] = []): Promise<string> {
  const scoped = argv.includes("--scoped");
  const names = SOURCES.map((source) => source.name);
  const gates = gatesOf(
    await readRuns(scoped),
    scoped ? undefined : ledgerStats(names, await loadLedgers()),
  );
  const { stdout } = await promisify(execFile)("git", ["rev-parse", "HEAD"], { cwd: ROOT_DIR });
  const coverage = coverageOf(gates, scoped ? "scoped" : "full", await workspacePackages());
  const stats: ParityStats = { version: 1, sha: stdout.trim(), coverage, gates };
  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(stats, null, 2)}\n`);
  return (
    `parity-stats: wrote ${path.relative(ROOT_DIR, OUTPUT_PATH)}, ${coverage.scope}, ` +
    `${coverage.packages.length} packages covered and ${coverage.excluded.length} excluded`
  );
}
