import { execFileSync, spawnSync } from "child_process";
import { existsSync, readFileSync } from "fs";
import { DIR_TO_PACKAGES, PACKAGES } from "./api-compare/config.js";
import { enrolledPackages, resultFile, ROOT_DIR, type Result } from "./changed.js";

export const description = "the pre-push hook: type errors, and whether parity:changed has run";

const CODE_RE = /\.(ts|tsx|mts|cts)$|(^|\/)tsconfig[^/]*\.json$|(^|\/)package\.json$/;
const COMPARED_RE = /^packages\/([^/]+)\/(?:lib|test)\//;
const ZERO = /^0+$/;

/** The commits a push sends to a branch, deletions and tags left out. */
export function pushedCommits(stdin: string): string[] {
  const shas = stdin
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter(([, sha, remote]) => sha && !ZERO.test(sha) && remote?.startsWith("refs/heads/"))
    .map(([, sha]) => sha);
  return [...new Set(shas)];
}

/** The packages whose `lib` or `test` a push changes. */
export function comparedPackages(files: readonly string[]): string[] {
  return [...new Set(files.flatMap((f) => COMPARED_RE.exec(f)?.[1] ?? []))].sort();
}

/**
 * The packages `parity:changed` has not measured as pushed. `objectAt` answers
 * the object id of a path in a tree, or "" where the tree has none.
 */
export function unmeasured(
  packages: readonly string[],
  result: Result | null,
  sha: string,
  objectAt: (tree: string, file: string) => string,
): string[] {
  if (result === null) return [...packages];
  return packages.filter((pkg) =>
    ["lib", "test", "parity"].some((dir) => {
      const file = `packages/${pkg}/${dir}`;
      return objectAt(sha, file) !== objectAt(result.tree, file);
    }),
  );
}

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT_DIR, encoding: "utf8", maxBuffer: 1 << 28 }).trim();
}

function objectAt(tree: string, file: string): string {
  const args = ["rev-parse", "--verify", "--quiet", `${tree}:${file}`];
  return spawnSync("git", args, { cwd: ROOT_DIR, encoding: "utf8" }).stdout.trim();
}

function readResult(): Result | null {
  const file = resultFile();
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Result) : null;
}

/** Whether CI compares `dir` under units of other names, which the scoped driver cannot take. */
export function comparedOnlyWhole(dir: string): boolean {
  return (DIR_TO_PACKAGES[dir] ?? []).some((unit) => unit !== dir && PACKAGES.includes(unit));
}

/**
 * Reads git's `<local ref> <local sha> <remote ref> <remote sha>` lines from stdin.
 * Stops a push of code whose tree fails `tsc --build`, and one that changes `lib` or
 * `test` of a compared package `pnpm parity:changed` has not measured as pushed. A
 * failure it recorded is printed and does not stop the push, since a scoped run can
 * red where CI's whole run is green.
 */
export function main(): number {
  const head = git("rev-parse", "HEAD");
  let status = 0;
  for (const sha of pushedCommits(readFileSync(0, "utf8"))) {
    if (sha !== head) {
      console.error(`pre-push: ${sha.slice(0, 10)} is not checked out here, so it is not checked`);
      continue;
    }
    const base = git("merge-base", "origin/main", sha);
    const files = git("diff", "--name-only", base, sha).split("\n").filter(Boolean);

    if (files.some((f) => CODE_RE.test(f))) {
      const dirty = git("status", "--porcelain", "-uall")
        .split("\n")
        .map((line) => line.slice(2).trim());
      const code = dirty.filter((f) => CODE_RE.test(f));
      if (code.length > 0)
        console.error(
          `pre-push: the type check reads the working tree, which differs from the push in ${code.join(", ")}`,
        );
      const tsc = spawnSync("node", ["scripts/typecheck.mjs"], { cwd: ROOT_DIR, stdio: "inherit" });
      if (tsc.status !== 0) {
        console.error("pre-push: `pnpm typecheck` fails on this tree, so it would fail CI's build");
        status = 1;
      }
    }

    const compared = comparedPackages(files);
    if (compared.length === 0) continue;
    const enrolled = enrolledPackages();
    const gated = compared.filter((pkg) => enrolled.has(pkg));
    const unscoped = compared.filter((pkg) => !enrolled.has(pkg) && comparedOnlyWhole(pkg));
    if (unscoped.length > 0)
      console.error(
        `pre-push: no scoped comparison covers ${unscoped.join(", ")}, so only CI's whole run checks it`,
      );
    const result = readResult();
    const missing = unmeasured(gated, result, sha, objectAt);
    if (missing.length > 0) {
      console.error(
        `pre-push: the comparison gates have not run on this ${missing.join(", ")}: run \`pnpm parity:changed\``,
      );
      status = 1;
    } else if (gated.length > 0 && result!.failed.length > 0) {
      console.error(
        `pre-push: \`pnpm parity:changed\` failed on this tree for ${result!.failed.join(", ")}. The push goes ahead; CI's run decides.`,
      );
    }
  }
  return status;
}
