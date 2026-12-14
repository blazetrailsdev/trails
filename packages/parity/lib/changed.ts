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
 * Each run records its result and the tree it measured, which the pre-push hook
 * reads (`pre-push.ts`).
 */
import { execFileSync, spawnSync } from "child_process";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import * as path from "path";
import { fileURLToPath } from "url";
import parityConfig from "../../../parity.config.js";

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

/** The units `parity.config.ts` compares out of one folder. */
function unitsIn(folder: string): string[] {
  return parityConfig.packages
    .filter((unit) => FOLDER_RE.exec(unit.tsRoot)?.[0] === folder)
    .map((unit) => unit.name);
}

/**
 * The unit of each changed folder, named for its folder where the folder holds
 * several: `activerecord` is the package its test support sits in, and
 * `actionpack` is none the scoped driver can take.
 */
export function changedPackages(files: string[]): string[] {
  const pkgs = new Set<string>();
  for (const f of files) {
    const folder = FOLDER_RE.exec(f)?.[0];
    if (folder === undefined) continue;
    const units = unitsIn(folder);
    if (units.length === 1) pkgs.add(units[0]);
    else if (units.length > 1 || folder.startsWith("packages/")) pkgs.add(path.basename(folder));
  }
  return [...pkgs].sort();
}

/** Why no scoped comparison runs for a changed folder. */
export function skipReason(pkg: string): string {
  const units = unitsIn(`packages/${pkg}`);
  if (units.length === 0 || units.includes(pkg)) return "no vendored lib path, not enrolled";
  return `compared as ${units.join(", ")}, which only CI's whole run covers`;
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

export interface Step {
  label: string;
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
export function steps(p: Plan, full: boolean): Step[] {
  const out: Step[] = [];
  if (full) {
    out.push({
      label: "parity:api (unscoped)",
      cmd: "env",
      args: ["API_COMPARE_FORCE=1", "pnpm", "parity:api"],
    });
  }
  for (const [i, pkg] of p.run.entries()) {
    const run = ["bash", "scripts/ci/scoped-comparison.sh", pkg];
    const [cmd, ...args] = i === 0 ? run : ["env", "COMPARISON_UNSCOPED_RAN=1", ...run];
    out.push({ label: pkg, cmd, args });
    if (AUDITED.includes(pkg)) {
      out.push({
        label: `${pkg} receipts`,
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

export interface Result {
  /** The tree object of the working tree the run measured, untracked files included. */
  tree: string;
  failed: string[];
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
  const p = plan(changedFiles(), enrolledPackages());
  if (p.run.length === 0 && p.skipped.length === 0 && !full) {
    console.log("parity:changed: no package changed against origin/main; nothing to compare");
    return 0;
  }
  for (const pkg of p.skipped) {
    console.log(`parity:changed: skip ${pkg} (${skipReason(pkg)})`);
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
  for (const step of steps(p, full)) {
    console.log(`\nparity:changed: ${step.label}`);
    if (sh(step.cmd, step.args) !== 0) failed.push(step.label);
  }

  writeFileSync(resultFile(), JSON.stringify({ tree, failed } satisfies Result));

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
