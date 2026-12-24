import { execFileSync, spawnSync } from "child_process";
import { readFileSync } from "fs";
import {
  changedPackages,
  enrolledPackages,
  isCurrent,
  objectsAt,
  readResult,
  ROOT_DIR,
  unitFolder,
  type Result,
} from "./changed.js";
import { ROOT_PACKAGE_DIRS, ROOT_PACKAGE_NAME } from "./api-compare/config.js";
import { isTrails } from "./config.js";
import { parityConfig } from "./root.js";
import { changesBetween } from "./inert.js";
import { RELEASE_VERSION_RE } from "./release-version.js";

export const description = "the pre-push hook: type errors, and whether parity:changed has run";

const CODE_RE = /\.(ts|tsx|mts|cts)$|(^|\/)tsconfig[^/]*\.json$|(^|\/)package\.json$/;

function comparedDir(file: string): string | undefined {
  if (ROOT_PACKAGE_DIRS.some((dir) => file.startsWith(`${dir}/`))) return ROOT_PACKAGE_NAME;
  return /^packages\/([^/]+)\/(?:lib|test)\//.exec(file)?.[1];
}

const CHANGED = isTrails(ROOT_DIR) ? "pnpm parity:changed" : "pnpm exec parity changed";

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

/** The `packages/*` directories whose `lib` or `test` a push changes in a unit of `enrolled`. */
export function comparedPackages(
  files: readonly string[],
  enrolled: ReadonlySet<string>,
): string[] {
  const compared = files.filter((f) => changedPackages([f]).some((unit) => enrolled.has(unit)));
  return [...new Set(compared.flatMap((f) => comparedDir(f) ?? []))].sort();
}

/** The enrolled units `files` change, grouped by the `packages/<dir>` that holds each. */
export function unitsByPackage(
  files: readonly string[],
  enrolled: ReadonlySet<string>,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const unit of changedPackages([...files]).filter((u) => enrolled.has(u))) {
    const dir =
      unit === ROOT_PACKAGE_NAME ? unit : /^packages\/([^/]+)$/.exec(unitFolder(unit) ?? "")?.[1];
    if (dir !== undefined) (out[dir] ??= []).push(unit);
  }
  return out;
}

/**
 * The packages `parity:changed` has not passed as pushed: a directory is
 * accepted only when every unit in `units[dir]` has a pass recorded from the
 * inputs `sha` holds.
 */
export function unmeasured(
  packages: readonly string[],
  units: Readonly<Record<string, readonly string[]>>,
  result: Result,
  sha: string,
  objects: (tree: string, files: string[]) => Record<string, string>,
): string[] {
  return packages.filter(
    (pkg) =>
      (units[pkg] ?? []).length === 0 ||
      !(units[pkg] ?? []).every(
        (u) => result.units[u]?.passed === true && isCurrent(result.units[u], sha, objects),
      ),
  );
}

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT_DIR, encoding: "utf8", maxBuffer: 1 << 28 }).trim();
}

/**
 * Reads git's `<local ref> <local sha> <remote ref> <remote sha>` lines from stdin.
 * Stops a push of code whose tree fails `tsc --build` (the config's `hooks.typecheck`), and one that changes `lib` or
 * `test` of a compared package `pnpm parity:changed` has not passed as pushed.
 * A change no gate can see (`inert.ts`) needs no pass.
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
    const { files, inert, tree } = changesBetween(base, sha, ROOT_DIR);
    const seen = files.filter((f) => !inert.has(f));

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

    if (!seen.some((f) => comparedDir(f) !== undefined)) continue;
    const enrolled = enrolledPackages();
    const gated = comparedPackages(seen, enrolled);
    const result = readResult();
    const missing = unmeasured(gated, unitsByPackage(seen, enrolled), result, tree, objectsAt);
    if (missing.length > 0) {
      console.error(
        `pre-push: the comparison gates have not passed on this ${missing.join(", ")}: run \`${CHANGED}\``,
      );
      status = 1;
    } else if (gated.length > 0 && result.failed.length > 0) {
      console.error(
        `pre-push: \`${CHANGED}\` failed on this tree for ${result.failed.join(", ")}. The push goes ahead; CI's run decides.`,
      );
    }
  }
  return status;
}
