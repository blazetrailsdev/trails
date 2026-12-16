/**
 * `pnpm parity:changed`: run the Rails API/Test Comparison gate stack locally,
 * scoped to each package the branch changed against `origin/main`, the example
 * apps and the gems they ship included.
 *
 * Each enrolled package (one with a vendored lib path) runs
 * `scripts/ci/scoped-comparison.sh <pkg>` in turn; the others are skipped
 * with a note. `--full` also runs the unscoped `pnpm parity:api` compare, so a
 * change to a shared package is compared against its callers in every
 * package; the scoped gate stack still runs only for the changed packages.
 * The receipt audit runs after the packages it covers, and the naming-shape
 * gate last, over a whole Ruby manifest. CI's full job stays the backstop.
 *
 * Each run records, per unit, whether it passed and the objects of every input
 * it read. A later run skips a unit whose pass still holds, and the pre-push
 * hook reads the same entries (`pre-push.ts`).
 */
import { execFileSync, spawnSync } from "child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import * as path from "path";
import { fileURLToPath } from "url";
import parityConfig from "../../../parity.config.js";
import { packageTestGlobs } from "./config.js";

export const description =
  "run the comparison gate stack scoped to each changed package (--full adds parity:api)";

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

export const SHARED_PACKAGES = ["ruby-compat", "activesupport"];

export interface Plan {
  run: string[];
  skipped: string[];
  shared: string[];
}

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
    const folder = FOLDER_RE.exec(f)?.[0];
    if (folder === undefined) continue;
    const units = unitsOf(f);
    if (units.length === 0 && folder.startsWith("packages/")) units.push(path.basename(folder));
    for (const unit of units) pkgs.add(unit);
  }
  return [...pkgs].sort();
}

export function plan(files: string[], enrolled: Set<string>): Plan {
  const pkgs = changedPackages(files);
  return {
    run: pkgs.filter((p) => enrolled.has(p)),
    skipped: pkgs.filter((p) => !enrolled.has(p)),
    shared: pkgs.filter((p) => SHARED_PACKAGES.includes(p)),
  };
}

const AUDITED = ["activerecord", "activemodel"];

const UNSCOPED_GATES = {
  reasons: ["packages/parity/lib/api-compare/lint-missing-rails-call-reasons.ts"],
  legacy: ["packages/parity/lib/lint-legacy-script-names.ts"],
};

export interface Step {
  label: string;
  unit?: string;
  cmd: string;
  args: string[];
}

/**
 * The unscoped compare runs first and forced: a scoped run leaves
 * `rails-api.json` holding only its package, and an unscoped compare that read
 * it would find no Ruby body for an `@inlinedFrom` tag in another package.
 *
 * Only the first scoped run runs the gates that read the whole repo whatever
 * the package.
 */
export function steps(p: Plan, full: boolean, skip: ReadonlySet<string> = new Set()): Step[] {
  const out: Step[] = [];
  if (full) {
    out.push({
      label: "parity:api (unscoped)",
      cmd: "env",
      args: ["API_COMPARE_FORCE=1", "pnpm", "parity:api"],
    });
  }
  const run = p.run.filter((pkg) => !skip.has(pkg));
  if (run.length === 0 && p.run.length > 0) {
    out.push(
      { label: "reasons", cmd: "pnpm", args: ["exec", "tsx", ...UNSCOPED_GATES.reasons] },
      { label: "legacy", cmd: "pnpm", args: ["exec", "tsx", ...UNSCOPED_GATES.legacy] },
    );
  }
  for (const [i, pkg] of run.entries()) {
    const scoped = ["bash", "scripts/ci/scoped-comparison.sh", pkg];
    const [cmd, ...args] = i === 0 ? scoped : ["env", "COMPARISON_UNSCOPED_RAN=1", ...scoped];
    out.push({ label: pkg, unit: pkg, cmd, args });
    if (AUDITED.includes(pkg)) {
      out.push({
        label: `${pkg} receipts`,
        unit: pkg,
        cmd: "pnpm",
        args: ["exec", "parity", "api:receipts", "--package", pkg, "--gate"],
      });
    }
  }
  if (p.run.length + p.skipped.length > 0) {
    out.push(
      { label: "whole Ruby manifest", cmd: "pnpm", args: ["exec", "parity", "api:ruby-extract"] },
      { label: "naming-shape", cmd: "pnpm", args: ["exec", "parity", "api:naming-shape"] },
    );
  }
  return out;
}

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT_DIR, encoding: "utf8" });
}

function changedFiles(): string[] {
  const base = git("merge-base", "origin/main", "HEAD").trim();
  const tracked = git("diff", "--name-only", base).split("\n");
  const untracked = git("ls-files", "--others", "--exclude-standard").split("\n");
  return [...tracked, ...untracked].filter(Boolean);
}

export interface UnitResult {
  /** The `packages/<dir>` (or `examples/<app>`) folders the unit compares. */
  dirs: string[];
  /** The object id of each input the run read, "" where the tree had none. */
  inputs: Record<string, string>;
  passed: boolean;
}

export interface Result {
  units: Record<string, UnitResult>;
  /** The steps of the last run that belong to no unit and failed. */
  failed: string[];
}

const GLOBAL_INPUTS = [
  "packages/ruby-compat",
  "packages/activesupport",
  "packages/parity",
  "parity.config.ts",
  "tsconfig.json",
  "parity/conventions.ts",
  "parity/unscoped.ts",
  "vendor/sources.lock.json",
  "vendor/sources.ts",
  "scripts/ci/scoped-comparison.sh",
  "scripts/ci/bg-gates.mjs",
];

/** The folder that holds `unit`'s source root. */
export function unitFolder(unit: string): string | undefined {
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
    for (const dep of dependencyFolders(folder)) folders.add(dep);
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

/** The unit names `scoped-comparison.sh` folds into `unit`'s run as its mixin closure. */
function mixinClosure(unit: string): string[] {
  const out = execFileSync("bash", ["scripts/ci/scoped-comparison.sh", unit], {
    cwd: ROOT_DIR,
    encoding: "utf8",
    env: { ...process.env, COMPARISON_PRINT_MIXINS: "1" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  return JSON.parse(out.trim().split("\n").at(-1) ?? "[]") as string[];
}

export function readResult(): Result {
  const file = resultFile();
  if (!existsSync(file)) return { units: {}, failed: [] };
  const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<Result>;
  return { units: parsed.units ?? {}, failed: parsed.failed ?? [] };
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

export function enrolledPackages(): Set<string> {
  const out = execFileSync("pnpm", ["--silent", "vendor:fetch", "--print-lib-paths"], {
    cwd: ROOT_DIR,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  return new Set(Object.keys(JSON.parse(out) as Record<string, string>));
}

function sh(cmd: string, args: string[]): number {
  return spawnSync(cmd, args, { cwd: ROOT_DIR, stdio: "inherit" }).status ?? 1;
}

export function main(argv: string[]): number {
  const full = argv.includes("--full");
  const force = argv.includes("--force");
  const p = plan(changedFiles(), enrolledPackages());
  if (p.run.length === 0 && p.skipped.length === 0 && !full) {
    console.log("parity:changed: no package changed against origin/main; nothing to compare");
    return 0;
  }
  for (const pkg of p.skipped) {
    console.log(`parity:changed: skip ${pkg} (no vendored lib path, not enrolled)`);
  }
  const failed: string[] = [];
  if (p.shared.length > 0 && !full) {
    console.error(
      `parity:changed: ${p.shared.join(", ")} changed. Other packages call into it, and a ` +
        "scoped run cannot see them. Run `pnpm parity:changed --full` to add the unscoped " +
        "pnpm parity:api compare.",
    );
    if (p.run.length === 0) return 1;
    failed.push(`${p.shared.join(", ")} (needs --full)`);
  }

  const tree = workingTree();
  const result = readResult();
  const skip = passedUnits(p, result, tree, force, objectsAt);
  for (const unit of skip) console.log(`parity:changed: skip ${unit} (passed on these inputs)`);
  const unitFailed = new Set<string>();
  const inputs = new Map<string, Record<string, string>>();
  for (const unit of p.run.filter((u) => !skip.has(u))) {
    let closure: string[] = [];
    try {
      closure = mixinClosure(unit);
    } catch (error) {
      console.error(
        `parity:changed: ${unit}: the mixin closure failed: ${(error as { stdout?: string }).stdout ?? String(error)}`,
      );
      failed.push(`${unit} (mixin closure)`);
      unitFailed.add(unit);
    }
    inputs.set(unit, objectsAt(tree, unitInputs(unit, closure)));
  }
  for (const step of steps(p, full, skip)) {
    console.log(`\nparity:changed: ${step.label}`);
    if (sh(step.cmd, step.args) !== 0) {
      failed.push(step.label);
      if (step.unit !== undefined) unitFailed.add(step.unit);
    }
  }

  for (const [unit, objects] of inputs) {
    const folder = unitFolder(unit);
    result.units[unit] = {
      dirs: folder === undefined ? [] : [folder],
      inputs: objects,
      passed: !unitFailed.has(unit),
    };
  }
  result.failed = failed.filter(
    (label) => !unitFailed.has(label.replace(/ (receipts|\(mixin closure\))$/, "")),
  );
  writeFileSync(resultFile(), JSON.stringify(result));

  console.log("");
  if (failed.length > 0) {
    console.error(`parity:changed: FAILED for ${failed.join(", ")}`);
    return 1;
  }
  console.log(`parity:changed: OK (${[...p.run, ...(full ? ["parity:api"] : [])].join(", ")})`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
