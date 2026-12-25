/**
 * `parity comparison:scopes [<unit> ...]`: runs the whole `parity comparison`
 * once and the one scoped to each unit named, every unit when none is, and
 * prints each failing row one run has and the other lacks.
 *
 * `PARITY_GATE_JOBS` bounds the processes: the whole run gives that many gates a
 * process, then that many units run at once with one gate each. The gates the
 * scoped stack leaves out by design (`GATES`) are named and not compared. A row
 * of the whole run belongs to the unit it names, or whose files it names; one
 * that names none is compared with every scoped run, when every unit has one.
 * A gate that one run skipped, since a gate before it failed, is named and not
 * compared: the gate that failed is.
 *
 * {@link KNOWN} lists the disagreements a story covers, keyed by
 * `<unit>/<gate>`. `parity marks` refuses an added row, and a row that no
 * longer disagrees fails here.
 */
import { spawn } from "child_process";
import { mkdir, open, readFile, rm } from "fs/promises";
import { availableParallelism } from "os";
import * as path from "path";
import { failingRows, gateFailures } from "./changed-summary.js";
import { GATES, locate } from "./comparison.js";
import {
  configOutputDir,
  libPathsFromConfig,
  packageRegisterDir,
  type ParityPackage,
} from "./config.js";
import { ensureMeasurableBuild } from "./api-compare/build-freshness.js";
import { PARITY_BIN } from "./api-compare/gate-regen.js";
import { pool } from "./pool.js";
import { ROOT_DIR, parityConfig } from "./root.js";
import { runFetch } from "./vendor-fetch.js";
import { SOURCES, VENDOR_DIR } from "./vendored.js";

export const description = "compare each unit's scoped comparison with the whole one ([unit ...])";

const KNOWN = "parity/scoped-verdicts-mark.json";
const OUTPUTS = path.join(configOutputDir(parityConfig, ROOT_DIR, "comparison"), "scopes");
const WHOLE = "whole";
const ANY_UNIT = "any-unit";
const LOG = "comparison.log";

/** One finding only `side` has. */
export interface Disagreement {
  unit: string;
  gate: string;
  side: "whole" | "scoped";
  row: string;
}

/** What `parity comparison` left: each failed gate's rows, and the gates an earlier failure skipped. */
export interface Verdicts {
  rows: Map<string, Set<string>>;
  skipped: Set<string>;
}

export interface Known {
  side: string;
  row: string;
  receipt: string;
}

const gatesDir = (dir: string): string => path.join(dir, "comparison/gates");
const idOf = (gate: string): string => gate.split("/")[0];

/**
 * The verdicts of the run that wrote `dir`, whose own paths read the same for
 * every run. A scoped run that ended before any gate failed the gate
 * `comparison`; there is nothing to compare with a whole one that did.
 */
export async function verdictsIn(dir: string, unit: string | null): Promise<Verdicts> {
  const spec = await readFile(path.join(gatesDir(dir), "spec.json"), "utf8").catch(() => null);
  if (spec === null) {
    const log = await readFile(path.join(dir, LOG), "utf8");
    if (unit === null) throw new Error(`no gate of the whole comparison ran:\n${log.trim()}`);
    const rows = new Map([["comparison", new Set(["no gate ran", ...failingRows(log)])]]);
    return { rows, skipped: new Set(FOLLOWED.map((g) => g.id)) };
  }
  const { failures, passed } = gateFailures(gatesDir(dir), unit, true);
  const same = (row: string): string =>
    row
      .replaceAll(dir, "<output>")
      .replaceAll(path.relative(ROOT_DIR, dir), "<output>")
      .replaceAll(`${ROOT_DIR}/`, "");
  const rows = new Map(
    failures.map((f) => [f.gate, new Set(f.rows.length > 0 ? f.rows.map(same) : ["no output"])]),
  );
  const ran = new Set([...passed, ...failures.map((f) => idOf(f.gate))]);
  const ids = (JSON.parse(spec) as { id: string }[]).map((g) => g.id);
  return { rows, skipped: new Set(ids.filter((id) => !ran.has(id))) };
}

const FOLLOWED = GATES.filter((g) => g.in !== "whole" && g.repoWide === undefined);
const FOLLOWED_SCRIPTS = FOLLOWED.find((g) => g.id === "post-compare" && g.in === "scoped")!
  .runs[0].split(" ")
  .filter((word) => word.endsWith(".ts"));

function isScoped(gate: string): boolean {
  const [id, script] = gate.split("/");
  return (
    FOLLOWED.some((g) => g.id === id) && (script === undefined || FOLLOWED_SCRIPTS.includes(script))
  );
}

function rootsOf(unit: ParityPackage): string[] {
  const roots = [unit.tsRoot, unit.testRoot, packageRegisterDir(unit)];
  return roots.filter((root) => root !== undefined).map((root) => `${root.replace(/\/$/, "")}/`);
}

/** The units `row` is a finding in: the one it opens with, else those that hold its file most closely. */
export async function unitsOf(row: string): Promise<string[]> {
  const [, first] = /^(?:[+~-] )?([\w-]+)(?=\s|:|$)/.exec(row) ?? [];
  const { packages } = parityConfig;
  if (packages.some((p) => p.name === first)) return [first];
  const file = (await locate(row, null))?.file;
  if (file === undefined) return [];
  const depths = packages.map((p) =>
    Math.max(0, ...rootsOf(p).map((root) => (file.startsWith(root) ? root.length : 0))),
  );
  const deepest = Math.max(...depths);
  return packages.filter((_, i) => deepest > 0 && depths[i] === deepest).map((p) => p.name);
}

/**
 * Each finding one side has and the other lacks, and in `uncompared` what has
 * no verdict to compare: a gate one run skipped, and the whole run's failing
 * rows of a gate only the whole stack has, of a package `scopable` does not
 * hold, or of no unit it can tell while some units have no scoped run.
 * `skipped` holds the `<unit>/<gate>` pairs one run skipped.
 */
export async function disagreements(
  whole: Verdicts,
  scoped: ReadonlyMap<string, Verdicts>,
  scopable: ReadonlySet<string>,
): Promise<{ found: Disagreement[]; uncompared: string[]; skipped: Set<string> }> {
  const found: Disagreement[] = [];
  const uncompared: string[] = [];
  const skipped = new Set<string>();
  const skips = (run: string, gates: readonly string[]): void => {
    if (gates.length > 0)
      uncompared.push(`${gates.join(", ")}: skipped by the ${run} run, a gate before it failed`);
  };
  skips(WHOLE, [...whole.skipped].filter(isScoped));
  for (const [unit, own] of scoped) {
    for (const gate of [...whole.skipped, ...own.skipped])
      skipped.add(`${unit}/${gate}`).add(`${ANY_UNIT}/${gate}`);
    skips(
      unit,
      [...own.skipped].filter((gate) => !whole.skipped.has(gate)),
    );
    for (const [gate, rows] of own.rows)
      for (const row of rows)
        if (!whole.skipped.has(idOf(gate)) && whole.rows.get(gate)?.has(row) !== true)
          found.push({ unit, gate, side: "scoped", row });
  }
  const everyUnit = [...scopable].every((unit) => scoped.has(unit));
  for (const [gate, rows] of whole.rows) {
    for (const row of rows) {
      const owners = await unitsOf(row);
      const owned = owners.length > 0;
      const asked = owned ? owners.filter((unit) => scoped.has(unit)) : [...scoped.keys()];
      if (asked.some((unit) => scoped.get(unit)!.rows.get(gate)?.has(row))) continue;
      const judgeable = owned ? owners.some((unit) => scopable.has(unit)) : everyUnit;
      const ran = asked.filter((unit) => !scoped.get(unit)!.skipped.has(idOf(gate)));
      if (!isScoped(gate) || !judgeable) uncompared.push(`${gate}: ${row}`);
      else if (ran.length > 0)
        found.push({ unit: owned ? ran[0] : ANY_UNIT, gate, side: "whole", row });
    }
  }
  return { found, uncompared, skipped };
}

/** Refuses a listed key of no unit in `enrolled`, which no run would judge, and a row with no story. */
export function checkKnown(
  known: Readonly<Record<string, readonly Known[]>>,
  enrolled: readonly string[],
): void {
  for (const [at, rows] of Object.entries(known)) {
    if (![...enrolled, ANY_UNIT].includes(at.split("/")[0]))
      throw new Error(`${KNOWN}: ${at}: no compared unit ${at.split("/")[0]}`);
    for (const { receipt } of rows)
      if (!/^CONVERGEABLE [a-z0-9]+(-[a-z0-9]+)+$/.test(receipt))
        throw new Error(`${KNOWN}: ${at}: "receipt" is CONVERGEABLE <story-id>, got "${receipt}"`);
  }
}

/**
 * `found` without the rows `known` lists, and the listed rows of the units
 * `judged` that no longer disagree. A row of a gate in `skipped` has no verdict.
 */
export function judge(
  found: readonly Disagreement[],
  known: Readonly<Record<string, readonly Known[]>>,
  judged: ReadonlySet<string>,
  skipped: ReadonlySet<string>,
): { unknown: Disagreement[]; stale: string[] } {
  const key = (at: string, side: string, row: string): string => [at, side, row].join("\n");
  const listed = new Set<string>();
  const now = new Set(found.map((d) => key(`${d.unit}/${d.gate}`, d.side, d.row)));
  const stale: string[] = [];
  for (const [at, rows] of Object.entries(known)) {
    const [unit, gate] = at.split("/");
    const compared = judged.has(unit) && !skipped.has(`${unit}/${gate}`);
    for (const { side, row } of rows) {
      listed.add(key(at, side, row));
      if (compared && !now.has(key(at, side, row))) stale.push(`${at}: ${side} only: ${row}`);
    }
  }
  const unknown = found.filter((d) => !listed.has(key(`${d.unit}/${d.gate}`, d.side, d.row)));
  return { unknown, stale };
}

async function compare(dir: string, unit: string | null, gates: number): Promise<void> {
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const log = await open(path.join(dir, LOG), "w");
  const scope = unit === null ? [] : ["--package", unit, "--no-repo-wide"];
  try {
    await new Promise<void>((resolve, reject) => {
      spawn("node", [PARITY_BIN, "comparison", ...scope], {
        cwd: ROOT_DIR,
        env: { ...process.env, PARITY_OUTPUT_DIR: dir, PARITY_GATE_JOBS: String(gates) },
        stdio: ["ignore", log.fd, log.fd],
      })
        .on("error", reject)
        .on("close", () => resolve());
    });
  } finally {
    await log.close();
  }
}

export async function main(argv: string[]): Promise<number> {
  const enrolled = Object.keys(libPathsFromConfig(parityConfig, ROOT_DIR));
  const wrong = argv.filter((unit) => !enrolled.includes(unit));
  if (wrong.length > 0)
    throw new Error(`parity comparison:scopes: no compared unit ${wrong.join(", ")}`);
  const units = argv.length > 0 ? [...new Set(argv)] : enrolled;
  const listed = await readFile(path.join(ROOT_DIR, KNOWN), "utf8").catch(() => "{}");
  const known = JSON.parse(listed) as Record<string, Known[]>;
  checkKnown(known, enrolled);
  const jobs = Math.max(1, Number(process.env.PARITY_GATE_JOBS) || availableParallelism() - 1);
  await runFetch({ offline: true, sources: SOURCES, vendorDir: VENDOR_DIR });
  await ensureMeasurableBuild(process.env);

  const timed = async (unit: string | null, gates: number): Promise<Verdicts> => {
    const dir = path.join(OUTPUTS, unit ?? WHOLE);
    const start = performance.now();
    await compare(dir, unit, gates);
    const verdicts = await verdictsIn(dir, unit);
    const failed = [...verdicts.rows.keys()].join(", ");
    const seconds = ((performance.now() - start) / 1000).toFixed(1);
    console.log(
      `${unit ?? WHOLE}: ${failed === "" ? "passed" : `failed ${failed}`} in ${seconds}s`,
    );
    return verdicts;
  };
  const whole = await timed(null, jobs);
  const scoped = new Map<string, Verdicts>();
  await pool(units, jobs, async (unit) => {
    scoped.set(unit, await timed(unit, 1));
    if (scoped.get(unit)!.rows.size === 0)
      await rm(path.join(OUTPUTS, unit), { recursive: true, force: true });
  });

  const { found, uncompared, skipped } = await disagreements(whole, scoped, new Set(enrolled));
  const everyUnit = units.length === enrolled.length;
  const judged = new Set([...units, ...(everyUnit ? [ANY_UNIT] : [])]);
  const { unknown, stale } = judge(found, known, judged, skipped);
  for (const row of uncompared) console.log(`not compared: ${row}`);
  for (const { unit, gate, side, row } of unknown)
    console.error(`${unit}/${gate}: ${side} only: ${row}`);
  for (const row of stale) console.error(`${KNOWN}: no longer disagrees, delete it: ${row}`);
  console.log(
    `parity comparison:scopes: ${units.length} unit(s), ${unknown.length} disagreement(s), ` +
      `${found.length - unknown.length} known, ${stale.length} stale, ${uncompared.length} not compared`,
  );
  return unknown.length + stale.length > 0 ? 1 : 0;
}
