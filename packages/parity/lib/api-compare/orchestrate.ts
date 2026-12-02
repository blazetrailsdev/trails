#!/usr/bin/env -S npx tsx
/**
 * In-process orchestrator for `pnpm parity:api` (driver: run.sh).
 *
 * The pipeline is a small dependency DAG:
 *
 *   fetch ──┬─> ruby-extract ─┬─> compare            (needs both extracts)
 *           └─> ts-extract  ──┘
 *                            └─> privates-manifest   (needs ruby-api.json)
 *                            └─> file-structure-manifest
 *
 * Historically each node ran as its own `pnpm tsx <script>` process, so the
 * pipeline paid the ~1.7s tsx/Node cold start SEVEN times (fetch ran twice:
 * once to clone, once for `--print-lib-paths`). Startup dwarfed the actual
 * work. This entrypoint pays it ONCE: every TypeScript phase runs in-process,
 * and only the Ruby extractor stays a subprocess (it's a `.rb`). The phases
 * are ordered to respect the DAG:
 *
 *   A. fetch (in-process)            — produces the vendored sources + lockfile
 *   B. ruby-extract (subprocess) ∥ ts-extract (in-process worker threads)
 *   C. compare ; privates ; file-structure  — all in-process, sequential
 *
 * Phase C steps are independent of each other but CPU-bound and synchronous,
 * so running them sequentially in one process (zero per-step startup) beats
 * spawning three parallel processes that each re-pay the cold start.
 *
 * Args ("$@" forwarded by run.sh — `--package`, `--public-only`, `--files`,
 * etc.) live on process.argv and are read directly by compare's main().
 *
 * `API_COMPARE_FORCE=1` forces full regeneration end-to-end (ts-extract and
 * ruby-extract honor it via their own gates; fetch drops its offline
 * fast-path). `API_COMPARE_REFRESH=1` re-clones sources via fetch --refresh.
 *
 * What FORCE does NOT cover: `packages/*\/dist`. It clears exactly the caches
 * this pipeline owns — the local mtime-keyed ts cache, the shared content-keyed
 * cache, and the ruby manifest's mtime gate. The compiled declarations siblings
 * resolve imports through are BUILD OUTPUT, not a cache, and nothing here
 * rebuilds them; a run against an unbuilt or stale `dist` reports different
 * totals no matter how forced it is. That is build-freshness.ts's job, which
 * aborts the run before any extraction.
 */
import { execFile } from "node:child_process";
import { readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { runFetch } from "../../../../vendor/fetch.js";
import {
  libEntryFilesManifest,
  libExtraPathsManifest,
  libPathsManifest,
} from "../../../../vendor/sources.js";
import { main as extractTsApi } from "./extract-ts-api.js";
import { main as runCompare } from "./compare.js";
import { labelNamingShapes } from "./naming-shape.js";
import {
  sharedCacheDir,
  hashParts,
  fileHash,
  readSharedFor,
  publishShared,
  pruneSharedCache,
} from "@blazetrails/parity/shared-cache";

const execFileAsync = promisify(execFile);

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(DIR, "../../../..");

const force = process.env.API_COMPARE_FORCE === "1";
const refresh = process.env.API_COMPARE_REFRESH === "1";

async function runRubyExtract(): Promise<void> {
  const { stdout, stderr } = await execFileAsync("ruby", [join(DIR, "extract-ruby-api.rb")], {
    env: {
      ...process.env,
      LIB_PATHS_JSON: JSON.stringify(libPathsManifest()),
      LIB_ENTRY_FILES_JSON: JSON.stringify(libEntryFilesManifest()),
      LIB_EXTRA_PATHS_JSON: JSON.stringify(libExtraPathsManifest()),
      LOCKFILE_PATH: join(ROOT, "vendor/sources.lock.json"),
    },
    maxBuffer: 64 * 1024 * 1024,
  });
  if (stdout) process.stdout.write(stdout);
  if (stderr) process.stderr.write(stderr);
}

const OUTPUT_DIR = join(DIR, "output");

// The three inputs the Ruby extractor's mtime gate watches: the lockfile
// (re-fetch), sources.ts (registry edits), and the extractor script
// (output-shape changes). The shared cache keys on their CONTENT instead, so a
// key computed in one worktree matches another's.
const RAILS_INPUTS = [
  join(ROOT, "vendor/sources.lock.json"),
  join(ROOT, "vendor/sources.ts"),
  join(DIR, "extract-ruby-api.rb"),
];

/** Content key for the Ruby manifest, or null if any input is missing. */
async function railsCacheKey(): Promise<string | null> {
  const inputs = await Promise.all(RAILS_INPUTS.map(fileHash));
  if (inputs.some((h) => h === null)) return null;
  return hashParts(inputs as string[]);
}

/**
 * True when `output/rails-api.json` is already newer than all three inputs the
 * Ruby extractor's mtime gate watches — i.e. this same worktree is warm and
 * Ruby would no-op. We check it before touching the shared cache so the common
 * warm path stays a few stats, not a multi-MB read+rewrite that bumps mtime.
 */
async function railsOutputFresh(railsOut: string): Promise<boolean> {
  try {
    const outMtime = (await stat(railsOut)).mtimeMs;
    const inMtimes = await Promise.all(RAILS_INPUTS.map((p) => stat(p).then((s) => s.mtimeMs)));
    return inMtimes.every((m) => outMtime >= m);
  } catch {
    return false;
  }
}

/**
 * Run the Ruby extractor, but first consult the cross-worktree shared cache.
 * A hit writes `output/rails-api.json` directly (the fresh mtime keeps the Ruby
 * extractor's own mtime gate satisfied) and skips the subprocess; a miss runs
 * Ruby and publishes the result for sibling worktrees.
 */
async function runRubyExtractShared(): Promise<void> {
  const railsOut = join(OUTPUT_DIR, "rails-api.json");
  // Warm same-worktree path: local output already current → Ruby would no-op,
  // so skip the shared cache entirely (no redundant read/rewrite of the file).
  if (!force && (await railsOutputFresh(railsOut))) return;

  const sharedDir = force ? null : await sharedCacheDir(ROOT);
  const key = sharedDir ? await railsCacheKey() : null;

  if (sharedDir && key) {
    const cached = await readSharedFor(sharedDir, "rails-api", key, ROOT);
    if (cached !== null) {
      await writeFile(railsOut, cached);
      process.stdout.write("Rails manifest served from shared cross-worktree cache\n");
      return;
    }
  }

  await runRubyExtract();

  if (sharedDir && key) {
    const produced = await readFile(railsOut, "utf-8").catch(() => null);
    if (produced !== null)
      await publishShared(sharedDir, "rails-api", key, produced, basename(ROOT));
  }
}

/** RFC 0208: the `shape` label needs both manifests, so it is stamped once both exist. */
async function labelTsApiShapes(): Promise<void> {
  const tsOut = join(OUTPUT_DIR, "ts-api.json");
  const [ts, rails] = await Promise.all(
    [tsOut, join(OUTPUT_DIR, "rails-api.json")].map(async (p) =>
      JSON.parse(await readFile(p, "utf-8")),
    ),
  );
  labelNamingShapes(ts, rails);
  await writeFile(tsOut, JSON.stringify(ts, null, 2));
}

async function main(): Promise<void> {
  // Phase A — fetch. On warm runs use the offline fast-path (trust the
  // lockfile pins, skip per-source `git rev-parse`); FORCE/REFRESH take the
  // full verifying path. The offline path never rewrites the lockfile, so the
  // ruby extractor's mtime cache gate stays valid.
  await runFetch({ refresh, offline: !force && !refresh });

  // Phase B — ruby (subprocess) and ts (in-process worker threads) in parallel.
  // Both only need fetch's vendored sources, which Phase A just produced.
  await Promise.all([runRubyExtractShared(), extractTsApi()]);
  await labelTsApiShapes();

  // Phase C — compare needs both extracts; the two manifests need only
  // ruby-api.json. All in-process and synchronous. The manifest scripts run
  // their work at module load, so importing them executes them.
  runCompare();
  await import("../../../../scripts/build-rails-privates-manifest.js");
  await import("../../../../scripts/build-rails-file-structure-manifest.js");

  // Phase D — prune the shared cache. Best-effort housekeeping: content keys
  // are append-only and CACHE_VERSION bumps orphan whole dirs, so without this
  // the cross-worktree cache grows without bound. Runs after the work so a
  // failure here can never affect the comparison result.
  if (!force) {
    const pruned = await pruneSharedCache(ROOT);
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
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? (err.stack ?? err.message) : err);
  process.exit(1);
});
