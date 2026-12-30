/**
 * `pnpm parity:changed`: run the Rails API/Test Comparison gate stack locally,
 * scoped to each package the branch changed against `origin/main`, the example
 * apps and the gems they ship included.
 *
 * Each enrolled package (one with a vendored lib path) runs
 * `parity comparison --package <pkg>`; the others are skipped with a note.
 * `--jobs=<n>` (or `PARITY_CHANGED_JOBS`) sets how many run at once, by default
 * a quarter of the cores; 1 runs them in turn. Each writes to its own
 * `output/changed/<pkg>`, kept if it fails, and prints as one block when it
 * ends if others run beside it. `--full` also runs the unscoped `pnpm parity:api` compare, so a
 * change to a shared package is compared against its callers in every
 * package; the scoped gate stack still runs only for the changed packages.
 * With `ruby-compat` changed it adds the other CI checks such a change can red in any package.
 * The count gates CI runs outside the stack ({@link COUNT_GATES}) run in turn beside the units.
 * A scoped run cannot tell a stale dead-port mark, so `--full` also runs that gate unscoped.
 * The gates that read the whole repo run first, and naming-shape, which needs a
 * whole Ruby manifest, last. CI's full job stays the backstop.
 *
 * Each run records, per unit, whether it passed and the objects of every input
 * it read. A later run skips a unit whose pass still holds, and starts with the units a
 * gate of their own failed: if one of those gates fails again, it ends there. A change
 * no gate can see (`inert.ts`) runs no unit, and the objects are those of the tree without it.
 *
 * Off CI a stale `dist` is built once, before any unit starts. The whole output
 * is kept in {@link LOG}, and a failed run ends with `changed-summary.ts`.
 */
import { execFileSync, spawn } from "child_process";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { availableParallelism, tmpdir } from "os";
import * as path from "path";
import { fileURLToPath } from "url";
import { ROOT_DIR, parityConfig } from "./root.js";
import { ensureMeasurableBuild } from "./api-compare/build-freshness.js";
import {
  gateFailure,
  gateFailures,
  renderSummary,
  type GateRun,
  type UnitFailures,
} from "./changed-summary.js";
import { ROOT_PACKAGE_NAME } from "./api-compare/config.js";
import { PARITY_BIN } from "./api-compare/gate-regen.js";
import { mixinClosure, scopedOutputDir } from "./comparison.js";
import {
  configOutputDir,
  isTrails,
  libPathsFromConfig,
  packageRegisterDir,
  packageTestGlobs,
} from "./config.js";
import { changesBetween } from "./inert.js";
import { pool } from "./pool.js";
import { runFetch } from "./vendor-fetch.js";
import { SOURCES, VENDOR_DIR } from "./vendored.js";

export const description =
  "run the comparison gate stack scoped to each changed package (--full, --force, --jobs=<n>)";

export const SHARED_PACKAGES = ["ruby-compat", "activesupport"];

export interface Plan {
  run: string[];
  skipped: string[];
  shared: string[];
  /** The units, enrolled or not, that only an inert file changed. */
  inert: string[];
  /** Whether a file that is not inert changed, in a unit or outside every one. */
  live: boolean;
}

const LOCK_FILES = ["pnpm-lock.yaml", "package-lock.json", "yarn.lock"];

const ROOT_INPUTS: readonly string[] = parityConfig.packages
  .filter((p) => p.name === ROOT_PACKAGE_NAME)
  .flatMap((p) => [
    p.tsRoot,
    (p.testRoot ?? p.tsRoot).replace(/\/$/, ""),
    packageRegisterDir(p),
    ...["package.json", "tsconfig.json", "tsconfig.test.json", ...LOCK_FILES],
  ]);

const FOLDER_RE = /^(?:(?:examples\/[^/]+\/)?packages|examples)\/[^/]+(?=\/)/;

/**
 * The units that compare `file`: the one whose source root holds it most
 * closely, or every one whose tests name it. A file in a unit's folder that is
 * neither (a `package.json`, a register) belongs to every unit in the folder.
 */
function unitsOf(file: string): string[] {
  const folder = FOLDER_RE.exec(file)?.[0];
  const units = parityConfig.packages.filter((u) => FOLDER_RE.exec(u.tsRoot)?.[0] === folder);
  const [closest] = units
    .filter((u) => file.startsWith(`${u.tsRoot}/`))
    .sort((a, b) => b.tsRoot.length - a.tsRoot.length);
  const testing = units.filter((u) => packageTestGlobs(u).some((g) => path.matchesGlob(file, g)));
  const naming = [...(closest ? [closest] : []), ...testing];
  return (naming.length > 0 ? naming : units).map((u) => u.name);
}

/** Each unit `files` changed, and each `packages/*` folder that holds none. */
export function changedPackages(files: string[]): string[] {
  const pkgs = new Set<string>();
  for (const f of files) {
    if (ROOT_PACKAGE_NAME !== undefined) {
      const inputs = [...ROOT_INPUTS, ...GLOBAL_INPUTS];
      if (inputs.some((i) => f === i || f.startsWith(`${i}/`))) pkgs.add(ROOT_PACKAGE_NAME);
      continue;
    }
    const folder = FOLDER_RE.exec(f)?.[0];
    if (folder === undefined) continue;
    const units = unitsOf(f);
    if (units.length === 0 && folder.startsWith("packages/")) units.push(path.basename(folder));
    for (const unit of units) pkgs.add(unit);
  }
  return [...pkgs].sort();
}

/**
 * The files the PR scoped comparison plans from: `files`, plus a
 * `package.json` for each `scope` folder that no file lies under most closely.
 */
export function scopedPlanFiles(files: string[], scope: string[]): string[] {
  const dirs = scope.map((d) => (d.startsWith("examples/") ? d : `packages/${d}`) + "/");
  const owner = (f: string) =>
    dirs.filter((d) => f.startsWith(d)).sort((a, b) => b.length - a.length)[0];
  const dependents = dirs.filter((d) => !files.some((f) => owner(f) === d));
  return [...files, ...dependents.map((d) => `${d}package.json`)];
}

export function plan(
  files: string[],
  enrolled: Set<string>,
  inert: ReadonlySet<string> = new Set(),
): Plan {
  const seen = files.filter((f) => !inert.has(f));
  const pkgs = changedPackages(seen);
  return {
    run: pkgs.filter((p) => enrolled.has(p)),
    skipped: pkgs.filter((p) => !enrolled.has(p)),
    shared: pkgs.filter((p) => SHARED_PACKAGES.includes(p)),
    inert: changedPackages(files).filter((p) => !pkgs.includes(p)),
    live: seen.length > 0,
  };
}

const UNSCOPED_GATES: Readonly<Record<string, string>> = {
  reasons: "parity:api:reasons",
  ...(isTrails(ROOT_DIR) ? { legacy: "legacy-names" } : {}),
};

const LINT_COUNTS = "parity:lint:counts";

/** The count gates CI runs in its Preflight and lint jobs, each against the merge base. */
const COUNT_GATES: readonly string[] = [
  "parity:api:sends",
  ...(isTrails(ROOT_DIR) ? ["parity:types:casts"] : []),
  "parity:marks",
  "parity:import-cycles",
  ...(isTrails(ROOT_DIR) ? [LINT_COUNTS] : []),
];

export interface Step {
  label: string;
  unit?: string;
  cmd: string;
  args: string[];
  env?: Record<string, string>;
  /** The gate that writes what the step reads: another step's label, or a gate of its unit. */
  after?: string;
}

export interface Schedule {
  /** The steps of each unit a gate of its own failed last time. They run before every other, in the pool. */
  again: Step[][];
  /** The steps that run in turn before any unit. */
  first: Step[];
  /** Each other unit's own steps, in order, then the count gates and the `ruby-compat` checks. The lists run in the pool. */
  units: Step[][];
  /** The steps that run in turn once every unit has ended. */
  last: Step[];
}

const UNIT_OUTPUTS = path.join(configOutputDir(parityConfig, ROOT_DIR, "comparison"), "changed");

/**
 * Where a unit's manifests go, so no two units read each other's. They are
 * about 60 MB a unit, so only a failed unit's outlive the run.
 */
export const unitOutputDir = scopedOutputDir;

const LOG = path.join(UNIT_OUTPUTS, "parity-changed.log");

function gateDir(unit: string): string {
  return path.join(unitOutputDir(unit), "comparison/gates");
}

function parity(label: string, ...args: string[]): Step {
  return { label, cmd: "node", args: [PARITY_BIN, ...args] };
}

const UNSCOPED_COMPARE = "parity:api (unscoped)";
const BUILD: Step = { label: "build", cmd: "pnpm", args: ["build"] };

function deadPorts(): Step {
  return { ...parity("dead-ports (unscoped)", "parity:api:dead"), after: UNSCOPED_COMPARE };
}

function rubyCompatChecks(): Step[][] {
  const script = (label: string, file: string): Step => ({
    label,
    cmd: "pnpm",
    args: ["tsx", file],
    after: BUILD.label,
  });
  return [
    [
      { ...parity("extra-surface (unscoped)", "parity:api:extra"), after: UNSCOPED_COMPARE },
      {
        ...parity("extra-surface gate (unscoped)", "parity:api:extra:gate"),
        after: UNSCOPED_COMPARE,
      },
    ],
    [parity("promise counts", "parity:promises")],
    [
      script("package size", "scripts/package-size/measure.ts"),
      script("bundle smoke", "scripts/package-size/bundle-smoke.ts"),
      script("consumer types", "scripts/package-size/consumer-types.ts"),
    ],
    [script("boot graph", "scripts/boot-graph/measure.mts")],
  ];
}

/**
 * The gates that read the whole repo whatever the package run once, before the
 * units, and the count gates once beside them. A failure of one counts against
 * the first unit that runs, so the next run does not skip that unit. The units in
 * `failing` are the schedule's `again`; `base` is what the ESLint counts are held to.
 */
export function steps(
  p: Plan,
  full: boolean,
  skip: ReadonlySet<string> = new Set(),
  failing: ReadonlySet<string> = new Set(),
  base = "origin/main",
): Schedule {
  const out: Schedule = { again: [], first: [], units: [], last: [] };
  const rubyCompat = full && isTrails(ROOT_DIR) && p.shared.includes("ruby-compat");
  if (rubyCompat) out.first.push(BUILD);
  if (full) out.first.push(parity(UNSCOPED_COMPARE, "api"));
  const run = p.run.filter((pkg) => !skip.has(pkg));
  if (p.run.length + p.inert.length > 0) {
    for (const [label, gate] of Object.entries(UNSCOPED_GATES)) {
      out.first.push({ ...parity(label, gate), unit: run[0] });
    }
  }
  for (const pkg of run) {
    (failing.has(pkg) ? out.again : out.units).push([
      {
        ...parity(pkg, "comparison", "--package", pkg, "--no-repo-wide"),
        unit: pkg,
        env: { PARITY_OUTPUT_DIR: unitOutputDir(pkg) },
      },
    ]);
  }
  const count = (g: string) => ({
    ...parity(g, g.slice("parity:".length), ...(g === LINT_COUNTS ? ["--base", base] : [])),
    unit: run[0],
  });
  if (p.live) out.units.push(COUNT_GATES.map(count));
  if (full) out.units.push([deadPorts()]);
  if (rubyCompat) out.units.push(...rubyCompatChecks());
  if (p.run.length + p.skipped.length > 0) {
    out.last.push(parity("whole Ruby manifest", "api:ruby-extract"), {
      ...parity("naming-shape", "api:naming-shape"),
      after: "whole Ruby manifest",
    });
  }
  return out;
}

/**
 * How many lists of `schedule.again` and `schedule.units` share the cores, and which steps do not print as they
 * run. The count gates run one at a time beside the rest, so they take no share: a lone unit
 * keeps every core and prints as it runs.
 */
export function sharing(
  schedule: Schedule,
  jobs: number,
): { lists: number; atOnce: number; held: ReadonlySet<Step> } {
  const counts = schedule.units.filter(([step]) => COUNT_GATES.includes(step.label));
  const lists = [...schedule.again, ...schedule.units];
  const others = lists.filter((list) => !counts.includes(list));
  const atOnce = Math.min(jobs, others.length);
  const held = atOnce > 1 ? lists : atOnce === 1 ? counts : [];
  return { lists: others.length, atOnce, held: new Set(held.flat()) };
}

/** How many units run at once: `--jobs=<n>`, else `PARITY_CHANGED_JOBS`, else a quarter of `cores`. */
export function poolSize(argv: readonly string[], env: string | undefined, cores: number): number {
  const flag = argv.find((a) => a === "--jobs" || a.startsWith("--jobs="));
  const given = flag === undefined ? env : flag.slice("--jobs=".length);
  const source = flag === undefined ? "PARITY_CHANGED_JOBS" : "--jobs=<n>";
  if (flag === undefined && !given) return Math.max(1, Math.floor(cores / 4));
  if (!/^[1-9]\d*$/.test(given ?? ""))
    throw new Error(`parity:changed: ${source} takes a whole number above 0, got "${given}"`);
  return Number(given);
}

/**
 * Runs `schedule`, its units at most `jobs` at a time, and answers the steps
 * that failed, in schedule order. A failed step stops none after it, but the run ends with
 * `schedule.again` where `failsAgain` holds of one that failed in it. `unitEnded`
 * is called with a unit's steps once the last of them has ended.
 */
export async function runSchedule(
  schedule: Schedule,
  jobs: number,
  run: (step: Step) => Promise<number>,
  unitEnded: (unit: readonly Step[]) => void = () => {},
  failsAgain: (step: Step) => boolean = () => false,
): Promise<Step[]> {
  const failed = new Set<Step>();
  const inTurn = async (list: readonly Step[]): Promise<void> => {
    for (const step of list) if ((await run(step)) !== 0) failed.add(step);
  };
  const inPool = (units: readonly Step[][]): Promise<void> =>
    pool(units, jobs, async (unit) => {
      await inTurn(unit);
      unitEnded(unit);
    });
  await inPool(schedule.again);
  if (![...failed].some(failsAgain)) {
    await inTurn(schedule.first);
    await inPool(schedule.units);
    await inTurn(schedule.last);
  }
  return stepsOf(schedule).filter((step) => failed.has(step));
}

function stepsOf({ again, first, units, last }: Schedule): Step[] {
  return [...again.flat(), ...first, ...units.flat(), ...last];
}

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT_DIR, encoding: "utf8" });
}

export interface UnitResult {
  /** The object id of each input the run read, "" where the tree had none. */
  inputs: Record<string, string>;
  passed: boolean;
  /** The unit's own gates that failed. */
  failedGates?: string[];
}

export interface Result {
  units: Record<string, UnitResult>;
}

const GLOBAL_INPUTS = [
  "packages/ruby-compat/lib",
  "packages/ruby-compat/package.json",
  "packages/activesupport/lib",
  "packages/activesupport/package.json",
  "packages/app-parity/lib",
  "packages/app-parity/package.json",
  "packages/parity/bin",
  "packages/parity/eslint",
  "packages/parity/lib",
  "packages/parity/package.json",
  "parity.config.ts",
  "tsconfig.json",
  "parity/conventions.ts",
  "parity/unscoped.ts",
  "vendor/sources.lock.json",
  "vendor/sources.ts",
];

/** The folder that holds `unit`'s source root. */
function unitFolder(unit: string): string | undefined {
  const tsRoot = parityConfig.packages.find((u) => u.name === unit)?.tsRoot;
  return tsRoot === undefined ? undefined : FOLDER_RE.exec(tsRoot)?.[0];
}

/** The `packages/<dir>` folders of the `@blazetrails/*` packages `folder`'s `package.json` names. */
function dependencyFolders(folder: string): string[] {
  const file = path.join(ROOT_DIR, folder, "package.json");
  if (!existsSync(file)) return [];
  const pkg = JSON.parse(readFileSync(file, "utf8")) as Record<string, Record<string, string>>;
  return Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies })
    .filter((dep) => dep.startsWith("@blazetrails/"))
    .map((dep) => {
      const dir = dep.slice("@blazetrails/".length);
      const folders = parityConfig.packages.map((u) => unitFolder(u.name));
      return folders.find((f) => f?.endsWith(`/${dir}`)) ?? `packages/${dir}`;
    });
}

/**
 * The paths whose objects decide whether a run of `unit` with `closure` still
 * holds: the folders of the unit, its closure and its `@blazetrails/*`
 * dependencies, every package `parity.config.ts` (their conventions merge into
 * the root's), each vendored source's bump ledger, and the shared inputs.
 */
export function unitInputs(unit: string, closure: readonly string[]): string[] {
  const paths = new Set(GLOBAL_INPUTS);
  const tsRoot = parityConfig.packages.find((u) => u.name === unit)?.tsRoot;
  if (tsRoot !== undefined) paths.add(tsRoot);
  for (const input of ROOT_INPUTS) paths.add(input);
  for (const u of parityConfig.packages) {
    const folder = unitFolder(u.name);
    if (folder !== undefined) paths.add(`${folder}/parity.config.ts`);
  }
  for (const ledger of git("ls-files", "--", "vendor/*/bump-ledger/*").split("\n")) {
    const dir = /^vendor\/[^/]+\/bump-ledger/.exec(ledger)?.[0];
    if (dir !== undefined) paths.add(dir);
  }
  const folders = new Set<string>();
  for (const name of [unit, ...closure]) {
    const folder = unitFolder(name);
    if (folder === undefined) continue;
    folders.add(folder);
    for (const dep of dependencyFolders(folder)) {
      paths.add(`${dep}/lib`);
      paths.add(`${dep}/package.json`);
      paths.add(`${dep}/tsconfig.json`);
    }
  }
  for (const folder of folders) {
    for (const sub of [
      "lib",
      "test",
      "parity",
      "package.json",
      "tsconfig.json",
      "tsconfig.test.json",
    ]) {
      paths.add(`${folder}/${sub}`);
    }
  }
  return [...paths].sort();
}

/** The units of `p` whose recorded pass still holds on `tree`; none under `force`. */
export function passedUnits(
  p: Plan,
  result: Result,
  tree: string,
  force: boolean,
  objects: (tree: string, files: string[]) => Record<string, string>,
): Set<string> {
  if (force) return new Set();
  return new Set(
    p.run.filter(
      (u) => result.units[u]?.passed === true && isCurrent(result.units[u], tree, objects),
    ),
  );
}

/** The units of `run` a gate of their own failed the last time they ran; none under `force`. */
export function failingUnits(run: readonly string[], result: Result, force: boolean): Set<string> {
  if (force) return new Set();
  return new Set(run.filter((u) => (result.units[u]?.failedGates ?? []).length > 0));
}

/** Whether a gate that failed for `unit` last time is one of `gates`, which failed now. */
export function isFailingAgain(result: Result, unit: string, gates: readonly string[]): boolean {
  return (result.units[unit]?.failedGates ?? []).some((gate) => gates.includes(gate));
}

/** Whether `entry` was recorded from the same inputs `tree` holds. */
export function isCurrent(
  entry: UnitResult | undefined,
  tree: string,
  objectsAt: (tree: string, files: string[]) => Record<string, string>,
): entry is UnitResult {
  if (entry === undefined) return false;
  const files = Object.keys(entry.inputs);
  const now = objectsAt(tree, files);
  return files.every((f) => (now[f] ?? "") === entry.inputs[f]);
}

/** The object id of each of `files` in `tree`, "" where it has none. */
export function objectsAt(tree: string, files: string[]): Record<string, string> {
  const out: Record<string, string> = Object.fromEntries(files.map((f) => [f, ""]));
  if (files.length === 0) return out;
  for (const line of git("ls-tree", "-t", "--full-tree", tree, "--", ...files).split("\n")) {
    const m = /^\S+ \S+ (\S+)\t(.*)$/.exec(line);
    if (m && m[2] in out) out[m[2]] = m[1];
  }
  return out;
}

function readResult(): Result {
  const file = resultFile();
  if (!existsSync(file)) return { units: {} };
  const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<Result>;
  return { units: parsed.units ?? {} };
}

/** Per worktree, since it sits in the worktree's own git directory. */
export function resultFile(): string {
  return path.resolve(ROOT_DIR, git("rev-parse", "--git-path", "parity-changed.json").trim());
}

function workingTree(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "parity-changed-"));
  try {
    const index = path.join(dir, "index");
    copyFileSync(path.resolve(ROOT_DIR, git("rev-parse", "--git-path", "index").trim()), index);
    const opts = {
      cwd: ROOT_DIR,
      encoding: "utf8",
      env: { ...process.env, GIT_INDEX_FILE: index },
    } as const;
    execFileSync("git", ["add", "-A"], opts);
    return execFileSync("git", ["write-tree"], opts).trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function enrolledPackages(): Set<string> {
  return new Set(Object.keys(libPathsFromConfig(parityConfig, ROOT_DIR)));
}

/** The command that reruns `step` alone. */
export function rerunCommand(step: Step): string {
  if (step.cmd === "pnpm") return ["pnpm", ...step.args].join(" ");
  return ["pnpm exec parity", ...step.args.slice(1)].join(" ");
}

/**
 * The failures of `failed`, per unit, those of the steps no unit owns under
 * `repo-wide`. A step whose `after` did not pass is counted as skipped.
 */
export function failuresOf(
  failed: readonly Step[],
  outputOf: (step: Step) => string,
  gates: (unit: string) => GateRun = (unit) => gateFailures(gateDir(unit), unit),
): UnitFailures[] {
  const out = new Map<string, UnitFailures>();
  const labels = new Set(failed.map((s) => s.label));
  for (const step of failed) {
    const own = step.label === step.unit ? step.unit : undefined;
    const run = own === undefined ? undefined : gates(own);
    const unit = own ?? "repo-wide";
    const entry = out.get(unit) ?? { unit, failures: [], skipped: 0 };
    out.set(unit, entry);
    if (
      step.after !== undefined &&
      !(run?.passed.includes(step.after) ?? !labels.has(step.after))
    ) {
      entry.skipped++;
    } else if (run !== undefined && step.label === own && run.failures.length > 0) {
      entry.failures.push(...run.failures);
      entry.skipped += run.skipped;
    } else {
      entry.failures.push(gateFailure(step.label, outputOf(step), rerunCommand(step)));
    }
  }
  return [...out.values()];
}

async function sh(
  step: Step,
  env: NodeJS.ProcessEnv,
  output: Buffer[],
  print: (chunk: Buffer) => void,
): Promise<number> {
  const add = (chunk: Buffer): void => {
    output.push(chunk);
    print(chunk);
  };
  add(Buffer.from(`\nparity:changed: ${step.label}\n`));
  return new Promise<number>((resolve) => {
    const child = spawn(step.cmd, step.args, {
      cwd: ROOT_DIR,
      env: { ...env, ...step.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.on("data", add);
    child.stderr.on("data", add);
    child.on("error", (error) => {
      add(Buffer.from(`parity:changed: ${step.label}: ${error.message}\n`));
      resolve(1);
    });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

export async function main(argv: string[]): Promise<number> {
  const full = argv.includes("--full");
  const force = argv.includes("--force");
  const cores = availableParallelism();
  const jobs = poolSize(argv, process.env.PARITY_CHANGED_JOBS, cores);
  const base = git("merge-base", "origin/main", "HEAD").trim();
  const { files, inert, tree } = changesBetween(base, workingTree(), ROOT_DIR);
  const enrolled = enrolledPackages();
  const seen = plan(files, enrolled, inert);
  const p = force ? { ...plan(files, enrolled), shared: seen.shared } : seen;
  if (!p.live && p.inert.length === 0 && !full) {
    console.log("parity:changed: nothing a gate reads changed against origin/main");
    return 0;
  }
  for (const pkg of p.skipped) {
    console.log(`parity:changed: skip ${pkg} (no vendored lib path, not enrolled)`);
  }
  for (const pkg of p.inert) {
    console.log(
      `parity:changed: skip ${pkg} (only Markdown, citations or untagged comments changed, which no gate reads)`,
    );
  }
  const failures: UnitFailures[] = [];
  if (p.shared.length > 0 && !full) {
    const shared = p.shared.join(", ");
    console.error(
      `parity:changed: ${shared} changed. Other packages call into it, and a ` +
        "scoped run cannot see them. Run `pnpm parity:changed --full` to add the unscoped " +
        "pnpm parity:api compare, and the CI checks a ruby-compat change can red.",
    );
    if (p.run.length === 0) return 1;
    const rows = ["other packages call into it, and a scoped run cannot see them"];
    const rerun = "pnpm parity:changed --full";
    failures.push({
      unit: shared,
      failures: [{ gate: "needs --full", rows, more: 0, rerun }],
      skipped: 0,
    });
  }

  const result = readResult();
  const skip = passedUnits(p, result, tree, force, objectsAt);
  for (const unit of skip) console.log(`parity:changed: skip ${unit} (passed on these inputs)`);
  const units = p.run.filter((u) => !skip.has(u));
  rmSync(UNIT_OUTPUTS, { recursive: true, force: true });
  mkdirSync(UNIT_OUTPUTS, { recursive: true });
  const emit = (chunk: Buffer | string): void => {
    process.stdout.write(chunk);
    appendFileSync(LOG, chunk);
  };
  if (units.length > 0 || full) {
    try {
      await runFetch({ offline: true, sources: SOURCES, vendorDir: VENDOR_DIR });
      await ensureMeasurableBuild(process.env);
    } catch (error) {
      emit(`${error instanceof Error ? error.message : String(error)}\n`);
      emit(`parity:changed: full output in ${path.relative(ROOT_DIR, LOG)}\n`);
      emit("parity:changed: FAILED before any gate ran: there is no current build\n");
      return 1;
    }
  }
  const unitFailed = new Set<string>();
  const inputs = new Map<string, Record<string, string>>();
  await pool(units, jobs, async (unit) => {
    let closure: string[] = [];
    try {
      closure = await mixinClosure(unit);
    } catch (error) {
      const output = String(error);
      emit(`parity:changed: ${unit}: the mixin closure failed: ${output}\n`);
      const rerun = `pnpm exec parity comparison --package ${unit}`;
      failures.push({
        unit,
        failures: [gateFailure("mixin closure", output, rerun)],
        skipped: 0,
      });
      unitFailed.add(unit);
    }
    inputs.set(unit, objectsAt(tree, unitInputs(unit, closure)));
  });
  const schedule = steps(p, full, skip, failingUnits(units, result, force), base);
  const { lists, atOnce, held } = sharing(schedule, jobs);
  if (atOnce > 1) {
    emit(
      `parity:changed: ${lists} units and checks, ${atOnce} at a time, each printed as it ends\n`,
    );
  }
  const unitEnv = {
    ...process.env,
    PARITY_GATE_JOBS:
      process.env.PARITY_GATE_JOBS ||
      String(Math.max(2, Math.floor((cores - 1) / Math.max(1, atOnce)))),
  };
  const outputs = new Map<Step, Buffer[]>();
  const outputOf = (step: Step): Buffer => Buffer.concat(outputs.get(step) ?? []);
  const pooled = new Set([...schedule.again, ...schedule.units].flat());
  const failedGates = (unit: string): string[] =>
    gateFailures(gateDir(unit), unit).failures.map((f) => f.gate);
  const failedSteps = await runSchedule(
    schedule,
    jobs,
    (step) => {
      const output: Buffer[] = [];
      outputs.set(step, output);
      const env = pooled.has(step) ? unitEnv : process.env;
      return sh(step, env, output, held.has(step) ? () => {} : emit);
    },
    (unit) => {
      if (atOnce > 1) for (const step of unit) emit(outputOf(step));
    },
    ({ unit }) => unit !== undefined && isFailingAgain(result, unit, failedGates(unit)),
  );
  const notRun = stepsOf(schedule).filter((step) => !outputs.has(step));
  if (atOnce === 1) for (const step of held) emit(outputOf(step));
  for (const step of failedSteps) {
    if (step.unit !== undefined) unitFailed.add(step.unit);
  }
  failures.push(...failuresOf(failedSteps, (step) => outputOf(step).toString("utf8")));
  for (const unit of units.filter((u) => !unitFailed.has(u))) {
    rmSync(unitOutputDir(unit), { recursive: true, force: true });
  }

  const unitsNotRun = new Set(notRun.flatMap((s) => (s.label === s.unit ? [s.unit] : [])));
  for (const [unit, objects] of inputs) {
    if (unitsNotRun.has(unit)) continue;
    result.units[unit] = {
      inputs: objects,
      passed: !unitFailed.has(unit),
      failedGates: unitFailed.has(unit) ? failedGates(unit) : [],
    };
  }
  writeFileSync(resultFile(), JSON.stringify(result));

  if (notRun.length > 0) {
    emit(
      `\nparity:changed: ended early, ${notRun.length} step(s) not run: a gate that failed last time failed again\n`,
    );
  }
  if (failures.length > 0) {
    emit(`\n${renderSummary(failures, path.relative(ROOT_DIR, LOG))}\n`);
    return 1;
  }
  const passed = [...p.run, ...(full ? ["parity:api"] : [])].join(", ");
  emit(`\nparity:changed: OK (${passed || "no unit to compare"})\n`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(await main(process.argv.slice(2)));
}
