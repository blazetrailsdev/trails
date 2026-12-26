import { Ajv } from "ajv";
import * as fs from "fs/promises";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { PACKAGES } from "../lib/api-compare/config.js";
import {
  coverageOf,
  gatesOf,
  ledgerStats,
  readRuns,
  workspacePackages,
  type Outputs,
  type ParityStats,
} from "../lib/parity-stats.js";
import { ROOT_DIR } from "../lib/root.js";
import { parseBumpLedgerSummaries } from "../lib/sync-stats/parse-bump-history.js";
import { contractValues } from "../lib/sync-stats/contract-values.js";
import { summaryLine, type LedgerRow } from "../lib/api-compare/bump-ledger.js";
import { CONTRACT_FIXTURES } from "./sync-stats/fixtures/logs/index.js";

const FIXTURES = path.join(import.meta.dirname, "sync-stats/fixtures");
const MAIN = ["main-141628128390", "main-141621823083"];

/** The fixtures no artifact can be built for, and the files of {@link Outputs} their commits never wrote. */
const LACKS_AN_OUTPUT: Record<string, string> = {
  "api-classes-modules-68428209182": "call-mismatches.json call-arg-mismatches.json",
  "api-earliest-66977852504": "api-comparison.json call-mismatches.json call-arg-mismatches.json",
  "wide-calls-84317713050": "call-arg-mismatches.json",
  "test-compare-entry-69171163021": "call-mismatches.json call-arg-mismatches.json",
};

/** The fixtures name `misplacedFiles` only where it is not 0. */
const outputsOf = async (name: string): Promise<Outputs> => {
  const run = JSON.parse(await fs.readFile(path.join(FIXTURES, `outputs/${name}.json`), "utf-8"));
  for (const row of run.api.results) row.misplacedFiles ??= 0;
  return run as Outputs;
};

describe("the gates of parity-stats.v1.json", () => {
  it.each(MAIN)("equal what the sync parses out of the log of %s", async (name) => {
    const log = await fs.readFile(path.join(FIXTURES, `logs/${name}.log`), "utf-8");
    const { steps: _steps, ...values } = contractValues(log);
    const sources = values.ledger.map((row) => row.source);
    const gates = gatesOf([await outputsOf(name)], ledgerStats(sources, new Map()));
    expect({
      api: gates["parity:api"].packages,
      privates: gates["parity:api:privates"].packages,
      tests: gates["parity:test"].packages,
      calls: gates["parity:api:calls"].total,
      callArgs: gates["parity:api:calls:args"].total,
      ledger: gates["parity:api:pins:ledger"]!.rows,
    }).toEqual(values);
  });

  it("cover every contract fixture whose commit wrote every output file", () => {
    expect([...MAIN, ...Object.keys(LACKS_AN_OUTPUT)].sort()).toEqual(
      Object.keys(CONTRACT_FIXTURES).sort(),
    );
  });

  it("count a ledger as the sync reads its summary lines", () => {
    const row = (name: string, kind: string) => ({ package: name, kind }) as LedgerRow;
    const rows = [row("rack", "removed"), row("rack", "drift"), row("arel", "drift")];
    const ledgers = new Map([["rails", [...rows, row("rack", "drift")]]]);
    const sources = ["rails", "thor"];
    const lines = sources.map((source) => summaryLine(source, ledgers.get(source) ?? []));
    expect(ledgerStats(sources, ledgers)).toEqual(parseBumpLedgerSummaries(lines.join("\n")));
  });

  it("sum the calls of a scoped job's units, and hold no ledger", async () => {
    const run = await outputsOf(MAIN[0]);
    const one = gatesOf([run]);
    const two = gatesOf([run, { ...run, tests: null }]);
    expect(two["parity:api:calls"].total!.total).toBe(2 * one["parity:api:calls"].total!.total);
    expect(two["parity:api:calls"].total!.percent).toBe(one["parity:api:calls"].total!.percent);
    expect(one).not.toHaveProperty("parity:api:pins:ledger");
    await expect(readRuns(["never-compared"])).rejects.toThrow("never-compared");
    expect(await readRuns([])).toEqual([]);
  });
});

describe("the coverage of parity-stats.v1.json", () => {
  const scopedTo = (...units: string[]) => {
    const row = { matched: 1, totalMethods: 1, percent: 100, misplacedFiles: 0 };
    const calls = { compared: 0, mismatched: 0 };
    const api = { results: units.map((name) => ({ package: name, ...row })) };
    return gatesOf([{ api, calls, callArgs: calls, tests: null }]);
  };

  it("names every package of the workspace once, covered or excluded", async () => {
    const workspace = await workspacePackages();
    const { packages: globs } = parse(
      await fs.readFile(path.join(ROOT_DIR, "pnpm-workspace.yaml"), "utf-8"),
    ) as { packages: string[] };
    const listed: string[] = [];
    for await (const file of fs.glob(
      globs.map((glob) => `${glob}/package.json`),
      { cwd: ROOT_DIR },
    ))
      listed.push(path.basename(path.dirname(file)));
    expect(new Set(listed).size).toBe(listed.length);
    for (const units of [[...PACKAGES], ["jwt"], []]) {
      const { packages, excluded } = coverageOf(scopedTo(...units), "scoped", workspace);
      const named = [...packages, ...excluded.map((e) => e.package)];
      expect(named.sort()).toEqual(listed.sort());
    }
  });

  it("says why a package is excluded", () => {
    const unit = (name: string, dir = name) => ({ name, tsRoot: `packages/${dir}/lib` });
    const units = [unit("ran"), unit("a", "two"), unit("b", "two"), unit("skipped"), unit("ts")];
    const dirs = ["ran", "two", "skipped", "ts", "tool"].map((dir) => `packages/${dir}`);
    const enrolled = ["ran", "a", "b"];
    const sources = [...enrolled, "skipped"];
    const enrollments = { compareApi: enrolled, compareTests: enrolled, sources };
    const at = (...ran: string[]) =>
      coverageOf(scopedTo(...ran), "scoped", dirs, units, enrollments);
    expect(at("ran", "b").packages).toEqual(["ran", "two"]);
    expect(at("ran").excluded).toEqual([
      { package: "skipped", reason: "exempt" },
      { package: "tool", reason: "not-enrolled" },
      { package: "ts", reason: "ts-only" },
      { package: "two", reason: "out-of-scope" },
    ]);
    const hash = (stats: ParityStats["coverage"]) => stats.gates["parity:api"].enrollmentHash;
    expect(hash(at("ran"))).toBe(hash(at("b")));
    const grown = { ...enrollments, compareApi: [...enrolled, "ts"] };
    expect(hash(coverageOf(scopedTo("ran"), "scoped", dirs, units, grown))).not.toBe(
      hash(at("ran")),
    );
  });
});

describe("parity-stats.v1.schema.json", () => {
  it("takes a full and a scoped file, and no removed or retyped field", async () => {
    const file = path.join(ROOT_DIR, "packages/parity/lib/parity-stats.v1.schema.json");
    const validate = new Ajv().compile(JSON.parse(await fs.readFile(file, "utf-8")) as object);
    const run = await outputsOf(MAIN[0]);
    const workspace = await workspacePackages();
    const stats = (scope: "full" | "scoped"): ParityStats => {
      const ledger = scope === "full" ? ledgerStats(["rails"], new Map()) : undefined;
      const gates = gatesOf([run], ledger);
      const coverage = coverageOf(gates, scope, workspace);
      return { version: 1, sha: "a".repeat(40), coverage, gates };
    };
    for (const scope of ["full", "scoped"] as const)
      expect(validate(stats(scope)), JSON.stringify(validate.errors)).toBe(true);

    const broken = (
      at: string[],
      change: (parent: Record<string, unknown>, key: string) => void,
    ) => {
      const copy = structuredClone(stats("full")) as unknown as Record<string, unknown>;
      const parent = at.slice(0, -1).reduce((node, key) => node[key] as typeof copy, copy);
      change(parent, at.at(-1)!);
      return validate(copy);
    };
    const rails = gatesOf([run])["parity:test"].packages.activerecord;
    const paths = [
      "version sha coverage gates coverage/scope coverage/packages coverage/excluded coverage/gates",
      "coverage/gates/parity:api:calls/packages coverage/gates/parity:api:calls/enrollment",
      "coverage/gates/parity:api:calls/enrollmentHash gates/parity:api",
      "gates/parity:api:calls/total/mismatched gates/parity:api:pins:ledger/rows/0/kind",
      ...Object.keys(rails).map((key) => `gates/parity:test/packages/activerecord/${key}`),
    ].flatMap((line) => line.split(" ").map((at) => at.split("/")));
    for (const gates of [["coverage", "gates"], ["gates"]]) {
      expect(broken([...gates, "misnamed"], (g, key) => (g[key] = g["parity:test"]))).toBe(false);
    }
    for (const at of paths) {
      const removed = broken(at, (parent, key) => delete parent[key]);
      const retyped = broken(at, (parent, key) => (parent[key] = { a: 1 }));
      expect({ removed, retyped }, String(at)).toEqual({ removed: false, retyped: false });
    }
  });
});
