#!/usr/bin/env -S npx tsx
import { execFile } from "node:child_process";
import { lstat, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { activeVersion, SOURCES, versionDir } from "../../../vendor/sources.js";

export const description =
  "rewrite unversioned or stale vendor citations to each source's active version";

const execFileAsync = promisify(execFile);

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/**
 * Tracked paths the rewrite never touches, because what they hold is code that
 * matches or builds a citation, or a fixture for such code — not a citation.
 * A key ending in `/` excludes the whole directory. Every entry names why.
 */
export const EXCLUDED: Readonly<Record<string, string>> = {
  "vendor/fetch.ts": "builds clone paths from the registry",
  "vendor/fetch.test.ts": "fixtures for the fetcher",
  "vendor/sources.lock.json": "registry data, not citations",
  "packages/parity/eslint/ruby-compat-needs-mri-citation.mjs": "matches and builds citations",
  "packages/parity/eslint/ruby-compat-needs-mri-citation.test.mjs":
    "fixtures for the citation rule's resolver",
  "packages/parity/test/api-compare/jsdoc-tag-line.test.ts": "fixtures for the tag-line parser",
  "packages/parity/eslint/inlined-from-placement.test.mjs":
    "fixtures for the @inlinedFrom placement rule's stale-version arm",
  "packages/parity/test/api-compare/lint-inlined-from.test.ts":
    "fixtures for the @inlinedFrom gate's stale-version arm",
  "packages/parity/lib/legacy-script-names.ts": "SKIPPED_PATHS is a path prefix, not a citation",
  "packages/parity/lib/vendor-recite.ts": "this codemod",
  "packages/parity/test/vendor-recite.test.ts": "the codemod's input-shape fixtures",
  "packages/parity/test/vendor-citations.test.ts": "the citation gate's input-shape fixtures",
};

export function isExcluded(path: string): boolean {
  return Object.keys(EXCLUDED).some((key) =>
    key.endsWith("/") ? path.startsWith(key) : path === key,
  );
}

function activeVersions(): Record<string, string> {
  return Object.fromEntries(SOURCES.map((s) => [s.name, activeVersion(s)]));
}

/**
 * Each source's active version read from `vendor/sources.lock.json` alone, so
 * a caller needs no fetched `vendor/<source>/` tree.
 */
export async function lockedVersions(root: string): Promise<Record<string, string>> {
  const lock = JSON.parse(await readFile(join(root, "vendor/sources.lock.json"), "utf8")) as {
    sources: Record<string, { ref: string }>;
  };
  return Object.fromEntries(
    Object.entries(lock.sources).map(([name, { ref }]) => [name, versionDir(ref)]),
  );
}

const VERSION_SEGMENT = /^v?\d[\w.-]*$/;

const SOURCE_NAMES = SOURCES.map((s) => s.name.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")).join("|");
const CITATION = new RegExp(`\\bvendor\\/(${SOURCE_NAMES})\\/([\\w.+-]+)(\\/?)`, "g");
const INLINED_FROM = new RegExp(
  `(@inlinedFrom[ \\t]+\\S+[ \\t]+)((?:${SOURCE_NAMES})\\/\\S+)`,
  "g",
);
/**
 * A `<source>/<version>/…` citation without the `vendor/` prefix, as parity
 * tables write it (`HOSTED_CLASSES`' `rails/v8.1.4.1/railties/…`). Its version
 * segment is required, so a bare `rails/` path that names no version is not a
 * citation.
 */
const BARE_CITATION = new RegExp(`(?<![\\w/.@-])(${SOURCE_NAMES})\\/(v?\\d[\\w.-]*)\\/`, "g");

/**
 * `text` with every citation naming its source's version in `versions`. An
 * `@inlinedFrom` citation, and any bare `<source>/<version>/` one, is resolved
 * with `vendor/` prepended and written back without it.
 */
export function reciteText(
  text: string,
  versions: Readonly<Record<string, string>> = activeVersions(),
): string {
  const tagged = text.replace(
    INLINED_FROM,
    (_match, head: string, citation: string) =>
      head + reciteText(`vendor/${citation}`, versions).slice("vendor/".length),
  );
  const bare = tagged.replace(BARE_CITATION, (match, name: string) => {
    if (versions[name] === undefined) return match;
    return reciteText(`vendor/${match}`, versions).slice("vendor/".length);
  });
  return bare.replace(CITATION, (_match, name: string, segment: string, slash: string) => {
    const version = versions[name];
    if (version === undefined) throw new Error(`no active version for vendor source "${name}"`);
    if (segment === "bump-ledger") return `vendor/${name}/${segment}${slash}`;
    if (VERSION_SEGMENT.test(segment)) return `vendor/${name}/${version}${slash}`;
    return `vendor/${name}/${version}/${segment}${slash}`;
  });
}

/**
 * `pnpm vendor:recite [--check]` (RFC 0159). Recite each of `paths` (relative
 * to `root`) in place and return the ones that changed: an unversioned
 * `vendor/<source>/…` citation gains its source's `activeVersion` segment, a
 * correctly versioned one is left alone, and a stale segment is replaced.
 * Tracked symlinks, submodules and binary files are skipped. With `check`,
 * nothing is written, and the CLI exits non-zero when anything would change.
 */
export async function recite(
  root: string,
  paths: readonly string[],
  opts: { check?: boolean } = {},
): Promise<string[]> {
  const changed: string[] = [];
  for (const path of paths) {
    const text = await citable(root, path);
    if (text === null) continue;
    const next = reciteText(text);
    if (next === text) continue;
    changed.push(path);
    if (!opts.check) await writeFile(join(root, path), next);
  }
  return changed;
}

/**
 * The `file:line` of every citation in `paths` (relative to `root`) whose
 * version segment is missing or names a version other than `versions`' — the
 * lines `recite` would rewrite.
 */
export async function unrecitedCitations(
  root: string,
  paths: readonly string[],
  versions: Readonly<Record<string, string>>,
): Promise<string[]> {
  const found: string[] = [];
  for (const path of paths) {
    const text = await citable(root, path);
    if (text === null) continue;
    text.split("\n").forEach((line, i) => {
      if (reciteText(line, versions) !== line) found.push(`${path}:${i + 1}`);
    });
  }
  return found;
}

async function citable(root: string, path: string): Promise<string | null> {
  if (isExcluded(path)) return null;
  const file = join(root, path);
  if (!(await lstat(file)).isFile()) return null;
  const text = await readFile(file, "utf8");
  return text.includes("\0") ? null : text;
}

export async function trackedFiles(root: string): Promise<string[]> {
  const { stdout } = await execFileAsync("git", ["ls-files", "-z"], {
    cwd: root,
    maxBuffer: 256 * 1024 * 1024,
  });
  return stdout.split("\0").filter(Boolean);
}

export async function main(argv: string[]): Promise<number> {
  const check = argv.includes("--check");
  const unknown = argv.filter((a) => a !== "--check");
  if (unknown.length > 0) throw new Error(`unknown flag: ${unknown[0]}`);

  const changed = await recite(REPO_ROOT, await trackedFiles(REPO_ROOT), { check });
  for (const path of changed) console.log(`${check ? "would recite" : "recited"} ${path}`);
  console.log(`${changed.length} file(s) ${check ? "carry a citation to recite" : "recited"}`);
  return check && changed.length > 0 ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    },
  );
}
