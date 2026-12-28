import { execFileSync, spawnSync } from "child_process";
import { readFileSync } from "fs";
import { ROOT_DIR, parityConfig } from "./root.js";
import { changesBetween } from "./inert.js";
import { RELEASE_VERSION_RE } from "./release-version.js";

export const description = "the pre-push hook: type errors";

const CODE_RE = /\.(ts|tsx|mts|cts)$|(^|\/)tsconfig[^/]*\.json$|(^|\/)package\.json$/;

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

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT_DIR, encoding: "utf8", maxBuffer: 1 << 28 }).trim();
}

/**
 * Reads git's `<local ref> <local sha> <remote ref> <remote sha>` lines from stdin.
 * Stops a push of code whose tree fails `tsc --build` (the config's `hooks.typecheck`).
 * The comparison gates are left to CI.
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
    const { files, inert } = changesBetween(base, sha, ROOT_DIR);

    const typecheck = parityConfig.hooks?.typecheck;
    if (
      typecheck !== undefined &&
      files.some((f) => CODE_RE.test(f) && !(inert.has(f) && RELEASE_VERSION_RE.test(f)))
    ) {
      const dirty = git("status", "--porcelain", "-uall")
        .split("\n")
        .map((line) => line.slice(2).trim());
      const code = dirty.filter((f) => CODE_RE.test(f));
      if (code.length > 0)
        console.error(
          `pre-push: the type check reads the working tree, which differs from the push in ${code.join(", ")}`,
        );
      const tsc = spawnSync(typecheck[0], typecheck.slice(1), { cwd: ROOT_DIR, stdio: "inherit" });
      if (tsc.status !== 0) {
        console.error(
          `pre-push: \`${typecheck.join(" ")}\` fails on this tree, so it would fail CI's build`,
        );
        status = 1;
      }
    }
  }
  return status;
}
