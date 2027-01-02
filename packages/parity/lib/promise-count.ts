/**
 * The no-void-promises count gate (RFC 0234 § 1, § 2).
 *
 * Counts, per package and per rule in {@link RULES}, the ESLint findings, and
 * fails when a package is above its committed mark in
 * each package's `parity/promise-count-mark.json`
 * (`scripts`, `website` and `parity` in the root `parity/` one). `eslint.config.mjs` holds the rules at `warn`
 * repo-wide, so a package with findings lints clean; this gate is what makes a
 * new finding red.
 *
 * The mark is ONLY-SHRINK and there is no reseed: `--tighten` writes each
 * linted package's mark DOWN to its measurement and never up, and a package
 * absent from the mark is held at 0. A finding converges by awaiting,
 * returning or `Thread`-owning the promise, never by raising a mark.
 *
 * With no arguments it lints the packages that differ from the merge base with
 * `origin/main`, uncommitted and untracked files included; `--all` lints every
 * package, which CI runs on `main`, and named packages lint those. `--changed
 * <ref>`, which CI runs on a PR, lints the packages {@link changedScope} gives
 * for the files that differ from `<ref>`, or every package when
 * {@link changesEveryPackage} holds of one. Both of these first fail any
 * mark raised above the mark committed at the ref. `--only a,b` and
 * `--except a,b` narrow the set, so CI can split the run across jobs: the mark
 * is per package, so each job checks exactly its own packages. `--tighten` and
 * the two filters start from every package unless one is named. `--cache <dir>`
 * serves a package's counts from `<dir>` while its {@link packageKeys} key
 * stands; without it every package is linted.
 *
 * Hard rules: no node:* imports, no process.*, async fs only, no third-party
 * runtime deps. The entry point throws on failure, which is the exit status.
 */

import { execFile } from "child_process";
import { ESLint } from "eslint";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import { ROOT_DIR, parityConfig } from "./root.js";
import { isCounts, readPackageMarks, writePackageMarks } from "./api-compare/baseline-json.js";
import { PACKAGE_TREES, ROOT_PACKAGE_DIRS, ROOT_PACKAGE_NAME } from "./api-compare/config.js";
import { packageFolders } from "./config.js";
import { pool } from "./pool.js";
import { hashParts, readShared, workspaceClosures, writeShared } from "./shared-cache.js";

export const description =
  "gate the floating, swallowed and constructor promise marks (--all, --tighten)";

export { ROOT_DIR };
export const MARK_GATE = "promise-count";

export const RULES = [
  "@typescript-eslint/no-floating-promises",
  "blazetrails/constructor-creates-no-promise",
  "blazetrails/no-swallowed-rejection",
  "blazetrails/no-floating-maybe-promise",
  "@typescript-eslint/no-misused-promises",
] as const;

/** Findings per rule, per package (`packages/<name>` is `<name>`; `scripts` is `scripts`). */
export type Counts = Record<string, Record<string, number>>;

/** The package a repo-relative path belongs to, or null outside the gate's scope. */
export function packageOf(file: string): string | null {
  const parts = file.split("/");
  if (parts[0] === "packages" && parts.length > 2) return parts[1];
  if (parts[0] === "scripts") return "scripts";
  if (ROOT_PACKAGE_DIRS.some((dir) => file.startsWith(`${dir}/`))) return ROOT_PACKAGE_NAME!;
  return null;
}

export function tally(results: { file: string; ruleIds: (string | null)[] }[]): Counts {
  const counts: Counts = Object.fromEntries(RULES.map((rule) => [rule, {}]));
  for (const { file, ruleIds } of results) {
    const pkg = packageOf(file);
    if (pkg === null) continue;
    for (const ruleId of ruleIds) {
      if (ruleId === null || !(ruleId in counts)) continue;
      counts[ruleId][pkg] = (counts[ruleId][pkg] ?? 0) + 1;
    }
  }
  return counts;
}

/** `rule::package` rows whose measurement is above the mark; an unmarked package's mark is 0. */
export function exceedances(mark: Counts, current: Counts): string[] {
  const rows: string[] = [];
  for (const rule of RULES) {
    for (const [pkg, n] of Object.entries(current[rule] ?? {}).sort()) {
      const allowed = mark[rule]?.[pkg] ?? 0;
      if (n > allowed) rows.push(`${rule}::${pkg}: mark ${allowed}, measured ${n}`);
    }
  }
  return rows;
}

/** The mark with every linted package written DOWN to its measurement; never up. */
export function tightened(mark: Counts, current: Counts, linted: string[]): Counts {
  const next: Counts = {};
  for (const rule of RULES) {
    const row: Record<string, number> = {};
    for (const [pkg, n] of Object.entries(mark[rule] ?? {})) {
      const measured = linted.includes(pkg) ? (current[rule]?.[pkg] ?? 0) : n;
      const kept = Math.min(n, measured);
      if (kept > 0) row[pkg] = kept;
    }
    next[rule] = Object.fromEntries(Object.entries(row).sort(([a], [b]) => (a < b ? -1 : 1)));
  }
  return next;
}

async function git(args: string[], cwd = ROOT_DIR): Promise<string> {
  const { stdout } = await promisify(execFile)("git", args, {
    cwd,
    maxBuffer: 1 << 26,
  });
  return stdout;
}

async function allPackages(): Promise<string[]> {
  const names = packageFolders(ROOT_DIR).map((dir) =>
    dir === ROOT_DIR ? ROOT_PACKAGE_NAME! : path.basename(dir),
  );
  return [...names, "scripts"].sort();
}

const MARK_FILE = `${MARK_GATE}-mark.json`;

/** A change to one of these can move any package's count, so it re-measures every package. */
export function changesEveryPackage(file: string): boolean {
  return (
    file.startsWith("eslint/") ||
    file.startsWith("packages/parity/eslint/") ||
    file === "eslint.config.mjs" ||
    file === "package.json" ||
    file === "pnpm-lock.yaml" ||
    file === `parity/${MARK_FILE}` ||
    file.startsWith("packages/parity/lib/promise-count") ||
    /^tsconfig[^/]*\.json$/.test(file)
  );
}

const PACKAGE_TSCONFIG_RE = /^packages\/([^/]+)\/tsconfig(?!\.test)[^/]*\.json$/;

/**
 * The packages of `all` that `files` re-measure: each one holding a file, and
 * each one that depends on (`closureOf`) a package whose tsconfig changed, a
 * `tsconfig.test*.json` left out; `scripts`, whose tsconfig references the
 * packages it imports, counts as depending on each. `widening` is the files
 * that re-measure all of them instead. A dependency's source re-measures its
 * dependents on `main` alone.
 */
export function changedScope(
  files: readonly string[],
  all: readonly string[],
  closureOf: (pkg: string) => readonly string[],
): { packages: string[]; widening: string[] } {
  const held = new Set(files.map(packageOf));
  const retyped = files.flatMap((file) => PACKAGE_TSCONFIG_RE.exec(file)?.[1] ?? []);
  return {
    packages: all.filter(
      (pkg) =>
        held.has(pkg) ||
        (retyped.length > 0 &&
          (pkg === "scripts" || closureOf(pkg).some((dep) => retyped.includes(dep)))),
    ),
    widening: files.filter(changesEveryPackage),
  };
}

const BASE = "origin/main";

/** Whether `args` leave the choice of packages to what differs from {@link BASE}. */
export function isScoped(args: readonly string[]): boolean {
  return args.length === 0;
}

async function mergeBase(): Promise<string> {
  try {
    return (await git(["merge-base", BASE, "HEAD"])).trim();
  } catch (error) {
    throw new Error(
      `promise-count gate: no merge base with ${BASE}; fetch it, name the packages or pass --all`,
      { cause: error },
    );
  }
}

async function workingFiles(ref: string): Promise<string[]> {
  const [diffed, untracked] = await Promise.all([
    git(["diff", "--name-only", "--no-renames", ref]),
    git(["ls-files", "--others", "--exclude-standard"]),
  ]);
  return `${diffed}${untracked}`.split("\n").filter((f) => f !== "");
}

/** `rule::package` rows whose mark is above the mark committed at `base`; an unmarked base package is 0, and a rule `base` does not mark is seeded. */
export function raisedMarks(base: Counts, mark: Counts): string[] {
  const rows: string[] = [];
  for (const rule of RULES) {
    if (base[rule] === undefined) continue;
    for (const [pkg, n] of Object.entries(mark[rule] ?? {}).sort()) {
      const was = base[rule]?.[pkg] ?? 0;
      if (n > was) rows.push(`${rule}::${pkg}: mark ${was} → ${n}`);
    }
  }
  return rows;
}

/** A package-major mark (`{ pkg: { rule: n } }`, as each file holds it) read rule-major, every rule present. */
export function ruleMajor(byPackage: Record<string, Record<string, number>>): Counts {
  const out: Counts = Object.fromEntries(RULES.map((rule) => [rule, {}]));
  for (const [pkg, row] of Object.entries(byPackage)) {
    for (const [rule, n] of Object.entries(row)) (out[rule] ??= {})[pkg] = n;
  }
  return out;
}

/** A rule-major mark as the package-major rows the mark files hold; a package with no count has no row. */
export function packageMajor(mark: Counts): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const [rule, row] of Object.entries(mark)) {
    for (const [pkg, n] of Object.entries(row)) if (n > 0) (out[pkg] ??= {})[rule] = n;
  }
  return out;
}

/**
 * The mark committed at `ref`: its per-package mark files, else null; any other git
 * failure throws.
 */
async function markAt(ref: string): Promise<Counts | null> {
  const files = (await git(["ls-tree", "-r", "--name-only", ref, "--", "packages", "parity"]))
    .split("\n")
    .filter((f) => path.basename(f) === MARK_FILE);
  if (files.length === 0) return null;
  const byPackage: Record<string, Record<string, number>> = {};
  for (const file of files) {
    const rows = JSON.parse(await git(["show", `${ref}:${file}`])) as Record<
      string,
      Record<string, number>
    >;
    for (const [pkg, row] of Object.entries(rows)) {
      if (Object.hasOwn(byPackage, pkg))
        throw new Error(`${ref}:${file}: ${MARK_GATE} mark ${pkg} is held twice`);
      byPackage[pkg] = row;
    }
  }
  return ruleMajor(byPackage);
}

const SOURCE_RE = /\.(?:[cm]?[jt]sx?|json)$/;
const ROOT_SOURCE_RE = /^(?:(?:parity\/.+|vendor\/[^/]+|[^/]+)\.m?ts)$/;
const TEST_IMPORT_RE = /["'`](?:(?:\.\.\/)+(?:packages\/)?|@blazetrails\/)([a-z0-9-]+)\/test\//g;

function sharedInput(file: string): boolean {
  return (
    (changesEveryPackage(file) && path.basename(file) !== MARK_FILE) ||
    file === "packages/parity/lib/config.ts" ||
    file === "vendor/sources.lock.json"
  );
}

function treeOf(file: string): string | null {
  const pkg = packageOf(file);
  if (pkg === null && ROOT_SOURCE_RE.test(file)) return ".";
  if (pkg === null || !SOURCE_RE.test(file) || /^packages\/[^/]+\/parity\/.+\.json$/.test(file))
    return null;
  return file.startsWith(`packages/${pkg}/test/`) ? `${pkg}/test` : pkg;
}

/**
 * The content key each package's counts are cached under:
 * {@link changesEveryPackage}'s files, the type each `parity.config.ts` imports,
 * the pin `tzinfo`'s generated data is built from, the package, and what it and its transitive `@blazetrails/*` dependencies
 * hold outside `test/`, tsconfigs and manifests included. A dependency's
 * `test/` counts only where an import names it, so a test edit leaves the
 * dependents that never read it cached. `scripts` and `parity`, whose tsconfigs
 * include files of every package, read every tree, as does the package of a
 * one-package repository.
 */
export async function packageKeys(
  packages: readonly string[],
  root = ROOT_DIR,
): Promise<Map<string, string>> {
  const listed = await git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"], root);
  const shared: string[] = [];
  const trees = new Map<string, string[]>();
  const testImports = new Map<string, Set<string>>();
  await pool([...new Set(listed.split("\0"))], 64, async (file) => {
    const tree = treeOf(file);
    if (tree === null && !sharedInput(file)) return;
    const text = await fs.readFile(path.join(root, file), "utf8").catch(() => null);
    if (text === null) return;
    const line = `${file}\t${hashParts([text])}`;
    if (sharedInput(file)) shared.push(line);
    if (tree === null) return;
    if (!trees.has(tree)) {
      trees.set(tree, []);
      testImports.set(tree, new Set());
    }
    trees.get(tree)!.push(line);
    for (const [, dep] of text.matchAll(TEST_IMPORT_RE)) testImports.get(tree)!.add(dep);
  });
  const closureOf = await workspaceClosures(path.join(root, "packages"));
  return new Map(
    packages.map((pkg) => {
      const queue =
        pkg === "scripts" || pkg === "parity" || pkg === ROOT_PACKAGE_NAME
          ? [...trees.keys()]
          : [`${pkg}/test`, ...closureOf(pkg)];
      const read = new Set<string>();
      for (const tree of queue) {
        if (read.has(tree)) continue;
        read.add(tree);
        for (const dep of testImports.get(tree) ?? []) queue.push(`${dep}/test`, ...closureOf(dep));
      }
      const lines = [...read].flatMap((tree) => trees.get(tree) ?? []);
      return [pkg, hashParts([...shared.sort(), "", ...lines.sort()]).slice(0, 16)];
    }),
  );
}

function lintTargets(pkg: string): string[] {
  if (pkg === ROOT_PACKAGE_NAME) return [...ROOT_PACKAGE_DIRS];
  return [pkg === "scripts" ? "scripts" : `packages/${pkg}`];
}

/** One `file:line message` row per fatal ESLint message: the file was not parsed, so it has no count. */
export function unparsed(
  results: readonly {
    file: string;
    messages: readonly { fatal?: boolean; line?: number; message: string }[];
  }[],
): string[] {
  return results.flatMap(({ file, messages }) =>
    messages
      .filter((m) => m.fatal === true)
      .map((m) => `${file}${m.line === undefined ? "" : `:${m.line}`} ${m.message}`),
  );
}

/** The findings of `packages`, linted in this process; a file ESLint cannot parse throws. */
export async function measureHere(packages: readonly string[]): Promise<Counts> {
  const eslint = new ESLint({
    cwd: ROOT_DIR,
    errorOnUnmatchedPattern: false,
    ruleFilter: ({ ruleId }) => (RULES as readonly string[]).includes(ruleId),
  });
  const results = (await eslint.lintFiles(packages.flatMap(lintTargets))).map((r) => ({
    file: path.relative(ROOT_DIR, r.filePath),
    messages: r.messages,
    ruleIds: r.messages.map((m) => m.ruleId),
  }));
  const failed = unparsed(results);
  if (failed.length > 0) {
    throw gateError(
      `promise-count gate: ESLint could not parse ${failed.length} file(s), so nothing counted them:\n` +
        failed.map((row) => `  ${row}`).join("\n"),
    );
  }
  return tally(results);
}

const GB = 2 ** 30;

/**
 * How many batches are linted at once: half of the cores, each lint keeping
 * about two busy, held to the free memory. `activerecord` peaks at 6 GB and a
 * batch at 5.4, so 6 GB are kept for one lane and 5.5 for each other.
 */
export function lintJobs(cores: number, freeBytes: number): number {
  const byMemory = 1 + Math.floor((freeBytes - 6 * GB) / (5.5 * GB));
  return Math.max(1, Math.min(Math.floor(cores / 2), byMemory));
}

const BATCH_PACKAGES = 8;
const BATCH_FILES = 900;

/**
 * `packages`, largest first, in batches of at most {@link BATCH_PACKAGES} and
 * {@link BATCH_FILES}; a package above that is a batch of its own. The
 * packages of a batch share the programs of what they depend on, most of a
 * small package's lint.
 */
export function lintBatches(
  packages: readonly string[],
  files: ReadonlyMap<string | null, number>,
): string[][] {
  const size = (pkg: string) => files.get(pkg) ?? 0;
  const batches: { packages: string[]; files: number }[] = [];
  for (const pkg of [...packages].sort((a, b) => size(b) - size(a))) {
    let batch = batches.find(
      (b) => b.packages.length < BATCH_PACKAGES && b.files + size(pkg) <= BATCH_FILES,
    );
    if (batch === undefined) batches.push((batch = { packages: [], files: 0 }));
    batch.packages.push(pkg);
    batch.files += size(pkg);
  }
  return batches.map((batch) => batch.packages);
}

async function fileCounts(): Promise<Map<string | null, number>> {
  const sizes = new Map<string | null, number>();
  for (const file of (await git(["ls-files", "--", ...PACKAGE_TREES, "scripts"])).split("\n")) {
    if (!/\.tsx?$/.test(file)) continue;
    const pkg = packageOf(file);
    sizes.set(pkg, (sizes.get(pkg) ?? 0) + 1);
  }
  return sizes;
}

/**
 * Each of {@link lintBatches} is linted in a child process: the TypeScript
 * programs a typed lint builds outlive their ESLint instance, so one process
 * over every package exhausts the 10 GB heap. After a child fails no other starts.
 */
export async function measure(
  packages: string[],
  jobs = lintJobs(os.availableParallelism(), os.freemem()),
): Promise<Counts> {
  const counts = tally([]);
  const errors: unknown[] = [];
  await pool(lintBatches(packages, await fileCounts()), jobs, async (batch) => {
    if (errors.length > 0) return;
    const started = performance.now();
    try {
      const { stdout } = await promisify(execFile)(
        "node",
        [
          "--import",
          import.meta.resolve("tsx"),
          "-e",
          `import(${JSON.stringify(import.meta.url)}).then((m) => m.measureHere(${JSON.stringify(batch)})).then((c) => console.log(JSON.stringify(c)))`,
        ],
        { cwd: ROOT_DIR, maxBuffer: 1 << 26 },
      );
      const some = JSON.parse(stdout.trim().split("\n").at(-1)!) as Counts;
      for (const rule of RULES) Object.assign(counts[rule], some[rule]);
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      console.log(`promise-count: ${seconds}s for ${batch.join(", ")}`);
    } catch (error) {
      errors.push(error);
    }
  });
  if (errors.length > 0) throw errors[0];
  return counts;
}

/**
 * {@link measure}, with each package whose key `dir` holds served from it and
 * the others written there. A null `dir` lints every package.
 */
export async function measureCached(
  packages: string[],
  dir: string | null,
  lint: (packages: string[]) => Promise<Counts> = measure,
  root = ROOT_DIR,
): Promise<{ counts: Counts; served: number }> {
  if (dir === null) return { counts: await lint(packages), served: 0 };
  const keys = await packageKeys(packages, root);
  const entry = (pkg: string) => [dir, `${MARK_GATE}-${pkg}`, keys.get(pkg)!] as const;
  const rows: Record<string, Record<string, number>> = {};
  for (const pkg of packages) {
    const body = await readShared(...entry(pkg));
    if (body !== null) rows[pkg] = JSON.parse(body) as Record<string, number>;
  }
  const missed = packages.filter((pkg) => !Object.hasOwn(rows, pkg));
  const linted = packageMajor(await lint(missed));
  for (const pkg of missed) {
    rows[pkg] = linted[pkg] ?? {};
    await writeShared(...entry(pkg), JSON.stringify(rows[pkg]), path.basename(root));
  }
  return { counts: ruleMajor(rows), served: packages.length - missed.length };
}

function gateError(message: string): Error {
  const error = new Error(message);
  error.stack = message;
  return error;
}

export async function main(args: string[] = []): Promise<string> {
  const byPackage = await readPackageMarks(MARK_GATE, isCounts, parityConfig);
  const mark = ruleMajor(byPackage);
  const closureOf = await workspaceClosures(path.join(ROOT_DIR, "packages"));
  const changed = args.indexOf("--changed");
  const scoped = isScoped(args);
  const ref = scoped ? await mergeBase() : changed >= 0 ? args[changed + 1] : undefined;
  const listAfter = (flag: string) => {
    const at = args.indexOf(flag);
    return at < 0 ? null : args[at + 1].split(",").filter((p) => p !== "");
  };
  const only = listAfter("--only");
  const except = listAfter("--except");
  const valued = new Set(
    ["--changed", "--only", "--except", "--cache"]
      .map((f) => args.indexOf(f) + 1)
      .filter((i) => i > 0),
  );
  const named = args.filter((a, i) => !a.startsWith("--") && !valued.has(i));
  const all = await allPackages();
  const local = scoped ? changedScope(await workingFiles(ref!), all, closureOf) : null;
  const differing = async () => {
    const files = (await git(["diff", "--name-only", "--no-renames", ref!]))
      .split("\n")
      .filter((f) => f !== "");
    const { packages, widening } = changedScope(files, all, closureOf);
    return widening.length > 0 ? all : packages;
  };
  const packages = (
    local !== null
      ? local.packages
      : ref !== undefined
        ? await differing()
        : named.length > 0
          ? named
          : all
  ).filter((p) => (only === null || only.includes(p)) && (except === null || !except.includes(p)));
  const scope = `scoped to what differs from ${BASE}`;
  const linted =
    local === null
      ? `${packages.length} package(s)`
      : `${packages.length} package(s) linted, ${scope}` +
        `${packages.length > 0 ? `: ${packages.join(", ")}` : ""}; --all lints every package`;
  if (local !== null && local.widening.length > 0) {
    console.log(
      `promise-count gate: ${local.widening[0]} can move every package's count, so CI lints ` +
        "them all. `pnpm parity:promises --all` does so locally.",
    );
  }
  const base = ref === undefined ? null : await markAt(ref);
  const raised = base === null ? [] : raisedMarks(base, mark);
  if (raised.length > 0) {
    throw gateError(
      `promise-count gate: ${raised.length} mark(s) raised above ${scoped ? BASE : ref}. The mark is ` +
        "ONLY-SHRINK; converge the finding instead:\n" +
        raised.map((row) => `  ${row}`).join("\n") +
        "\npromise-count gate: FAILED (0 package(s) linted" +
        `${scoped ? `, ${scope}` : ""})`,
    );
  }
  const cacheDir = args.includes("--cache") ? args[args.indexOf("--cache") + 1] : null;
  const { counts: current, served } = await measureCached(packages, cacheDir);
  if (args.includes("--tighten")) {
    await writePackageMarks(
      MARK_GATE,
      packageMajor(tightened(mark, current, packages)),
      parityConfig,
      Object.keys(byPackage),
    );
    return `promise-count: mark tightened over ${packages.length} package(s)`;
  }
  const grew = exceedances(mark, current);
  if (grew.length > 0) {
    throw gateError(
      `promise-count gate: ${grew.length} rule/package pair(s) above the mark. ` +
        "Await, return or Thread-own the promise; never raise the mark:\n" +
        grew.map((row) => `  ${row}`).join("\n") +
        `\npromise-count gate: FAILED (${linted})`,
    );
  }
  const fromCache = cacheDir === null ? "" : `, ${served} from the cache`;
  return `promise-count gate: OK (${linted}${fromCache})`;
}
