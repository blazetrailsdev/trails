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
 * package, and named packages lint those. `--changed <ref>`, which CI runs,
 * lints the packages holding a file that differs from `<ref>`, or every package
 * when {@link changesEveryPackage} holds of one. Both of these first fail any
 * mark raised above the mark committed at the ref. `--only a,b` and
 * `--except a,b` narrow the set, so CI can split the run across jobs: the mark
 * is per package, so each job checks exactly its own packages. `--tighten` and
 * the two filters start from every package unless one is named.
 *
 * Hard rules: no node:* imports, no process.*, async fs only, no third-party
 * runtime deps. The entry point throws on failure, which is the exit status.
 */

import { execFile } from "child_process";
import { ESLint } from "eslint";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import { ROOT_DIR, parityConfig } from "./root.js";
import { readPackageMarks, writePackageMarks } from "./api-compare/baseline-json.js";
import { PACKAGE_TREES, ROOT_PACKAGE_DIRS, ROOT_PACKAGE_NAME } from "./api-compare/config.js";
import { packageFolders } from "./config.js";
import { pool } from "./pool.js";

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

async function git(args: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)("git", args, {
    cwd: ROOT_DIR,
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

/** A change to one of these can move any package's count, so it re-measures every package. */
export function changesEveryPackage(file: string): boolean {
  return (
    file.startsWith("eslint/") ||
    file.startsWith("packages/parity/eslint/") ||
    file === "eslint.config.mjs" ||
    file === "package.json" ||
    file === "pnpm-lock.yaml" ||
    file.startsWith("packages/parity/lib/promise-count") ||
    path.basename(file) === `${MARK_GATE}-mark.json` ||
    /(?:^|\/)tsconfig[^/]*\.json$/.test(file)
  );
}

async function changedPackages(ref: string): Promise<string[]> {
  const files = (await git(["diff", "--name-only", ref])).split("\n").filter((f) => f !== "");
  if (files.some(changesEveryPackage)) return allPackages();
  return [...new Set(files.map(packageOf).filter((p): p is string => p !== null))].sort();
}

const BASE = "origin/main";

/** Whether `args` leave the choice of packages to what differs from {@link BASE}. */
export function isScoped(args: readonly string[]): boolean {
  return args.length === 0;
}

/** The packages of `all` that hold one of `files`, and the files CI lints every package for. */
export function localScope(
  files: readonly string[],
  all: readonly string[],
): { packages: string[]; widening: string[] } {
  const held = new Set(files.map(packageOf));
  return {
    packages: all.filter((pkg) => held.has(pkg)),
    widening: files.filter(changesEveryPackage),
  };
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
    .filter((f) => path.basename(f) === `${MARK_GATE}-mark.json`);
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

function lintTargets(pkg: string): string[] {
  if (pkg === ROOT_PACKAGE_NAME) return [...ROOT_PACKAGE_DIRS];
  return [pkg === "scripts" ? "scripts" : `packages/${pkg}`];
}

/** One package's findings, linted in this process. */
export async function measureOne(pkg: string): Promise<Counts> {
  const eslint = new ESLint({
    cwd: ROOT_DIR,
    errorOnUnmatchedPattern: false,
    ruleFilter: ({ ruleId }) => (RULES as readonly string[]).includes(ruleId),
  });
  const results = await eslint.lintFiles(lintTargets(pkg));
  return tally(
    results.map((r) => ({
      file: path.relative(ROOT_DIR, r.filePath),
      ruleIds: r.messages.map((m) => m.ruleId),
    })),
  );
}

const GB = 2 ** 30;

/**
 * How many packages are linted at once: a third of the cores, each lint keeping
 * about two busy, held to the free memory. `activerecord` peaks at 6 GB and the
 * others at about 2, so 6 GB are kept for one lane and 2.5 for each other.
 */
export function lintJobs(cores: number, freeBytes: number): number {
  const byMemory = 1 + Math.floor((freeBytes - 6 * GB) / (2.5 * GB));
  return Math.max(1, Math.min(Math.floor(cores / 3), byMemory));
}

async function largestFirst(packages: readonly string[]): Promise<string[]> {
  const sizes = new Map<string | null, number>();
  for (const file of (await git(["ls-files", "--", ...PACKAGE_TREES, "scripts"])).split("\n")) {
    if (!/\.tsx?$/.test(file)) continue;
    const pkg = packageOf(file);
    sizes.set(pkg, (sizes.get(pkg) ?? 0) + 1);
  }
  return [...packages].sort((a, b) => (sizes.get(b) ?? 0) - (sizes.get(a) ?? 0));
}

/**
 * Each package is linted in a child process: the TypeScript programs a typed
 * lint builds outlive their ESLint instance, so one process over every package
 * exhausts the 10 GB heap. After a child fails no other starts.
 */
export async function measure(
  packages: string[],
  jobs = lintJobs(os.availableParallelism(), os.freemem()),
): Promise<Counts> {
  const counts = tally([]);
  const errors: unknown[] = [];
  await pool(await largestFirst(packages), jobs, async (pkg) => {
    if (errors.length > 0) return;
    try {
      const { stdout } = await promisify(execFile)(
        "node",
        [
          "--import",
          import.meta.resolve("tsx"),
          "-e",
          `import(${JSON.stringify(import.meta.url)}).then((m) => m.measureOne(${JSON.stringify(pkg)})).then((c) => console.log(JSON.stringify(c)))`,
        ],
        { cwd: ROOT_DIR, maxBuffer: 1 << 26 },
      );
      const one = JSON.parse(stdout.trim().split("\n").at(-1)!) as Counts;
      for (const rule of RULES) Object.assign(counts[rule], one[rule]);
    } catch (error) {
      errors.push(error);
    }
  });
  if (errors.length > 0) throw errors[0];
  return counts;
}

function gateError(message: string): Error {
  const error = new Error(message);
  error.stack = message;
  return error;
}

export async function main(args: string[] = []): Promise<string> {
  const byPackage = await readPackageMarks<Record<string, number>>(MARK_GATE, parityConfig);
  const mark = ruleMajor(byPackage);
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
    ["--changed", "--only", "--except"].map((f) => args.indexOf(f) + 1).filter((i) => i > 0),
  );
  const named = args.filter((a, i) => !a.startsWith("--") && !valued.has(i));
  const local = scoped ? localScope(await workingFiles(ref!), await allPackages()) : null;
  const packages = (
    local !== null
      ? local.packages
      : ref !== undefined
        ? await changedPackages(ref)
        : named.length > 0
          ? named
          : await allPackages()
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
  const current = await measure(packages);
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
  return `promise-count gate: OK (${linted})`;
}
