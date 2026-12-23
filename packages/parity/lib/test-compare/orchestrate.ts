#!/usr/bin/env -S pnpm exec tsx
/**
 * In-process orchestrator for `pnpm parity:test`.
 *
 * The pipeline is a small dependency DAG:
 *
 *   fetch ──┬─> ruby-extract ─┬─> compare   (needs both extracts)
 *           └─> ts-extract  ──┘
 *
 * Historically each node ran as its own process — `pnpm --silent vendor:fetch`,
 * a second `pnpm --silent vendor:fetch --print-test-paths` for the TEST_PATHS_JSON
 * handoff, `pnpm tsx extract-ts-tests.ts`, `pnpm tsx compare.ts` — so the
 * pipeline paid the ~1.7s tsx/Node cold start four times over. This entrypoint
 * pays it ONCE: every TypeScript phase runs in-process, and only the Ruby
 * extractor stays a subprocess (it's a `.rb`). The test-paths manifest that
 * used to come from a whole extra fetch process is now just a
 * `testPathsManifest()` call.
 *
 * Args (`--package`, `--missing`, `--json`,
 * `--incomplete`, `--gates`, `--check`, …) are passed straight through to
 * test-compare's main(); only `--cached` is consumed here.
 *
 * `TEST_COMPARE_FORCE=1` forces a full run end-to-end, mirroring
 * `API_COMPARE_FORCE`: it overrides `--cached`, drops fetch's offline
 * fast-path, and bypasses the shared Rails-manifest cache.
 *
 * The Ruby extract is the dominant cost of a full run (~25s of ~31s), and every
 * worktree extracts the same vendored Rails, so it goes through the same
 * content-keyed cross-worktree cache api-compare uses
 * (`packages/parity/lib/api-compare/shared-cache.ts`): the first worktree to extract a
 * given `vendor/` + extractor pays for all of them.
 */
import { execFile } from "node:child_process";
import { access, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { vendoredSourceFiles } from "../config.js";
import { runFetch } from "../vendor-fetch.js";
import { SOURCES, testExtraPathsManifest, testPathsManifest, VENDOR_DIR } from "../vendored.js";
import { loadTestLedger } from "../api-compare/bump-ledger.js";
import { main as extractTsTests } from "./extract-ts-tests.js";
import { main as runCompare } from "./compare.js";
import {
  sharedCacheDir,
  hashParts,
  fileHash,
  readSharedFor,
  publishShared,
  pruneSharedCache,
} from "@blazetrails/parity/shared-cache";
import { outputDir } from "../output-dir.js";
import { ROOT_DIR as ROOT, parityConfig } from "../root.js";

export const description = "fetch, extract both sides and compare the Rails and TS test suites";

const execFileAsync = promisify(execFile);

const DIR = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = outputDir("test-compare");

const force = process.env.TEST_COMPARE_FORCE === "1";

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function runRubyExtract(): Promise<void> {
  const { stdout, stderr } = await execFileAsync("ruby", [join(DIR, "extract-ruby-tests.rb")], {
    cwd: ROOT,
    env: {
      ...process.env,
      TEST_PATHS_JSON: JSON.stringify(testPathsManifest()),
      TEST_EXTRA_PATHS_JSON: JSON.stringify(testExtraPathsManifest()),
      TEST_COMPARE_OUTPUT_DIR: OUTPUT_DIR,
      LOCKFILE_PATH: join(ROOT, "vendor/sources.lock.json"),
    },
    maxBuffer: 64 * 1024 * 1024,
  });
  if (stdout) process.stdout.write(stdout);
  if (stderr) process.stderr.write(stderr);
}

/**
 * The test-compare analogue of api-compare's `RAILS_INPUTS`: the lockfile
 * (re-fetch), sources.ts and parity.config.ts (registry edits, whence `testPathsManifest()`), and
 * the extractor script (output-shape changes). The shared cache keys on their
 * CONTENT, so a key computed in one worktree matches another's.
 */
const RAILS_INPUTS = [
  ...vendoredSourceFiles(parityConfig, ROOT),
  join(ROOT, "parity.config.ts"),
  join(DIR, "../vendored-sources.ts"),
  join(DIR, "extract-ruby-tests.rb"),
];

/** Content key for the Rails test manifest, or null if any input is missing. */
async function railsCacheKey(): Promise<string | null> {
  const inputs = await Promise.all(RAILS_INPUTS.map(fileHash));
  if (inputs.some((h) => h === null)) return null;
  return hashParts(inputs as string[]);
}

/**
 * True when `output/rails-tests.json` is already newer than every input and holds
 * every package: this worktree is warm, so re-running Ruby would reproduce it byte
 * for byte. Checked before the shared cache so the common warm path never pays a
 * multi-MB rewrite. Unlike api-compare's extractor the Ruby side has no
 * mtime gate of its own, so this is the only thing standing between a warm run
 * and the ~25s subprocess.
 */
export async function railsOutputFresh(
  railsOut: string,
  inputs: readonly string[] = RAILS_INPUTS,
  packages: readonly string[] = Object.keys(testPathsManifest()),
): Promise<boolean> {
  try {
    const outMtime = (await stat(railsOut)).mtimeMs;
    const inMtimes = await Promise.all(inputs.map((p) => stat(p).then((s) => s.mtimeMs)));
    return inMtimes.every((m) => outMtime >= m) && (await isWhole(railsOut, packages));
  } catch {
    return false;
  }
}

async function isWhole(
  railsOut: string,
  packages: readonly string[] = Object.keys(testPathsManifest()),
): Promise<boolean> {
  const body = await readFile(railsOut, "utf-8").catch(() => null);
  if (body === null) return false;
  const manifest = JSON.parse(body) as { packages: Record<string, unknown> };
  return packages.every((pkg) => Object.hasOwn(manifest.packages, pkg));
}

/**
 * Run the Ruby extractor, but first consult the cross-worktree shared cache.
 * A hit writes `output/rails-tests.json` directly and skips the subprocess; a
 * miss runs Ruby and publishes the result for sibling worktrees.
 * `TEST_COMPARE_FORCE=1` bypasses both layers, as `API_COMPARE_FORCE` does.
 */
async function runRubyExtractShared(): Promise<void> {
  const railsOut = join(OUTPUT_DIR, "rails-tests.json");
  if (!force && (await railsOutputFresh(railsOut))) {
    process.stdout.write("Rails test manifest is current; skipping Ruby extract\n");
    return;
  }

  const sharedDir = force ? null : await sharedCacheDir(ROOT, process.env.PARITY_CACHE_DIR);
  const key = sharedDir ? await railsCacheKey() : null;

  if (sharedDir && key) {
    const cached = await readSharedFor(sharedDir, "rails-tests", key, ROOT);
    if (cached !== null) {
      await mkdir(OUTPUT_DIR, { recursive: true });
      await writeFile(railsOut, cached);
      process.stdout.write("Rails test manifest served from shared cross-worktree cache\n");
      return;
    }
  }

  await runRubyExtract();

  if (sharedDir && key) {
    const produced = await readFile(railsOut, "utf-8").catch(() => null);
    if (produced !== null) {
      await publishShared(sharedDir, "rails-tests", key, produced, basename(ROOT));
    }
  }
}

/**
 * Whether extraction can be skipped: `--cached` asked for it AND both
 * manifests are already on disk, whole. A missing or scoped manifest falls back to
 * a full run, with the same two messages run.sh's bash version printed.
 */
async function cacheHit(cached: boolean): Promise<boolean> {
  if (!cached) return false;
  const present =
    (await isWhole(join(OUTPUT_DIR, "rails-tests.json"))) &&
    (await exists(join(OUTPUT_DIR, "ts-tests.json")));
  if (present) {
    process.stdout.write("==> Using cached rails-tests.json + ts-tests.json (--cached)\n");
    return true;
  }
  process.stderr.write(
    "==> --cached requested but cache missing or scoped; running full extract\n",
  );
  return false;
}

export async function main(argv: string[] = []): Promise<void> {
  const cached = argv.includes("--cached") && !force;
  const forwardArgs = argv.filter((a) => a !== "--cached");

  if (!(await cacheHit(cached))) {
    // Warm runs take fetch's offline fast-path (trust the lockfile pins, skip
    // per-source `git rev-parse`); FORCE takes the full verifying path.
    await runFetch({ offline: !force, sources: SOURCES, vendorDir: VENDOR_DIR });

    // Both extracts need only fetch's vendored sources, so they run in
    // parallel: ruby as a subprocess, ts in-process.
    await Promise.all([runRubyExtractShared(), extractTsTests()]);
  }

  await prune();

  runCompare(forwardArgs, OUTPUT_DIR, await loadTestLedger());
}

/**
 * Prune the shared cache, api-compare's Phase D. The `rails-tests` entries this
 * orchestrator publishes are content-keyed and therefore append-only — every
 * `vendor/sources.lock.json` bump mints a new key and orphans the old multi-MB
 * manifest — so a checkout that runs `parity:test` but never `parity:api`
 * would otherwise grow the shared directory without bound.
 *
 * Unlike api-compare's, this runs *before* the comparison rather than after:
 * `compare.ts`'s `main()` exits the process on a gate failure, so housekeeping
 * placed after it would be skipped on exactly the runs that keep happening.
 * It stays best-effort either way — every failure is swallowed, so it can
 * change neither the comparison result nor the exit code. `TEST_COMPARE_FORCE=1`
 * skips it, mirroring `API_COMPARE_FORCE`.
 */
async function prune(): Promise<void> {
  if (force) return;
  try {
    const pruned = await pruneSharedCache(ROOT, { override: process.env.PARITY_CACHE_DIR });
    if (
      pruned.removedEntries ||
      pruned.removedFragments ||
      pruned.removedVersionDirs ||
      pruned.removedLegacyDir
    ) {
      process.stdout.write(
        `Pruned shared cache: ${pruned.removedEntries} stale entr${pruned.removedEntries === 1 ? "y" : "ies"}, ` +
          `${pruned.removedFragments} tmp fragment${pruned.removedFragments === 1 ? "" : "s"}, ` +
          `${pruned.removedVersionDirs} superseded version dir${pruned.removedVersionDirs === 1 ? "" : "s"}` +
          `${pruned.removedLegacyDir ? ", plus the pre-rename api-compare-cache tree" : ""}\n`,
      );
    }
  } catch {
    // best-effort housekeeping
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? (err.stack ?? err.message) : err);
    process.exit(1);
  });
}
