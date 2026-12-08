/**
 * The merged unported-file register. Entry schema lives in ./types.ts, the
 * entries themselves in each package's `parity.config.ts`.
 *
 * Entry order carries no meaning — every predicate here is a `.some()`
 * existence check over the whole array — so the concatenation below is fixed
 * only to keep the merged array deterministic.
 */

import * as path from "path";

import { loadPackageParityConfigs } from "../config.js";
import type { UnportedFile } from "./types.js";
import { UNSCOPED_UNPORTED_FILES } from "../../../../parity/unscoped.js";

export type { UnportedFile } from "./types.js";

const ROOT = path.resolve(import.meta.dirname, "../../../..");

export const UNPORTED_FILES: UnportedFile[] = [
  ...(await loadPackageParityConfigs(ROOT)).flatMap((c) => c.unportedFiles ?? []),
  ...UNSCOPED_UNPORTED_FILES,
];

export function isSourceUnported(file: string, pkg?: string): boolean {
  return unportedSourceEntry(file, pkg) !== undefined;
}

/**
 * test-compare keys actionpack's Rails tests by sub-framework
 * (`packages/parity/lib/test-compare/compare.ts` `PKG_SRC_DIRS`); a row is scoped by the
 * trails package that holds the port.
 */
const PACKAGE_SCOPES: Record<string, readonly string[]> = {
  actionpack: [
    "actionpack",
    "actiondispatch",
    "actioncontroller",
    "abstractcontroller",
    "actionpackversion",
  ],
};

function scopeMatches(scope: string | undefined, pkg: string | undefined): boolean {
  if (scope === undefined || pkg === undefined) return true;
  return (PACKAGE_SCOPES[scope] ?? [scope]).includes(pkg);
}

/** The entry that makes {@link isSourceUnported} true, for its `reason`. */
export function unportedSourceEntry(file: string, pkg?: string): UnportedFile | undefined {
  return UNPORTED_FILES.find((e) => {
    if (!e.pattern) return false;
    // A leading "/" anchors the pattern to a path boundary — same rule as
    // `isTestFileUnported` below — so a basename entry cannot swallow a longer
    // basename that ends with it (`version.rb` vs `gem_version.rb`).
    const matched = e.pattern.startsWith("/")
      ? file === e.pattern.slice(1) || file.includes(e.pattern)
      : file.includes(e.pattern);
    if (!matched) return false;
    // `package` only exists on the pattern-bearing variant of the union.
    const scope = "package" in e ? e.package : undefined;
    return scopeMatches(scope, pkg);
  });
}

export function isTestFileUnported(testFile: string, pkg?: string): boolean {
  return UNPORTED_FILES.some((e) => {
    if (!e.testFile || e.tests) return false;
    const scope = "package" in e ? e.package : undefined;
    if (!scopeMatches(scope, pkg)) return false;
    const p = e.testFile;
    // A leading "/" anchors the pattern to a path boundary: match the exact
    // basename (`testFile === p.slice(1)`, for top-level files with no dir
    // prefix) or a literal substring with the slash (`testFile.includes(p)`,
    // for files under a subdir).  Without a leading "/", plain substring.
    if (p.startsWith("/")) return testFile === p.slice(1) || testFile.includes(p);
    return testFile.includes(p);
  });
}

export function isTestCaseUnported(
  testFile: string,
  testName: string,
  className?: string,
): boolean {
  return UNPORTED_FILES.some(
    (e) =>
      e.testFile &&
      e.tests &&
      testFile.includes(e.testFile) &&
      e.tests.includes(testName) &&
      (e.className === undefined || e.className === className),
  );
}
