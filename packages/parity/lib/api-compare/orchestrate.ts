#!/usr/bin/env -S pnpm exec tsx
/**
 * In-process orchestrator for `pnpm parity:api`.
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
 * Args (`--package`, `--public-only`, `--files`, etc.) are main's `argv`,
 * handed on to compare's main() and to the two manifest builders' main().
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
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { runFetch } from "../vendor-fetch.js";
import { main as extractTsApi } from "./extract-ts-api.js";
import { main as runCompare } from "./compare.js";
import { PACKAGES } from "./config.js";
import { runRubyExtract } from "./ruby-extract.js";
import {
  findParityConfig,
  importParityConfig,
  packageConfigSetUnchanged,
  packageParityConfigFiles,
} from "../config.js";
import { manifestRootOf } from "./config.js";
import { compileConventions } from "../conventions.js";
import { main as buildRailsPrivatesManifest } from "./build-rails-privates-manifest.js";
import { main as buildRailsFileStructureManifest } from "./build-rails-file-structure-manifest.js";
import { labelNamingShapes } from "./naming-shape.js";
import {
  sharedCacheDir,
  hashParts,
  fileHash,
  readSharedFor,
  publishShared,
  pruneSharedCache,
} from "@blazetrails/parity/shared-cache";
import { outputDir } from "../output-dir.js";

export const description = "fetch, extract both sides and compare the Rails and TS APIs";

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(DIR, "../../../..");

const force = process.env.API_COMPARE_FORCE === "1";
const refresh = process.env.API_COMPARE_REFRESH === "1";

const OUTPUT_DIR = outputDir("api-compare");

// The inputs the Ruby extractor's mtime gate watches: the lockfile
// (re-fetch), sources.ts (registry edits), parity.config.ts (package Ruby
// roots) with each package's own config, and the extractor script
// (output-shape changes). The shared cache keys on their CONTENT instead, so a
// key computed in one worktree matches another's.
const RAILS_INPUTS = [
  join(ROOT, "vendor/sources.lock.json"),
  join(ROOT, "vendor/sources.ts"),
  join(DIR, "../vendored-sources.ts"),
  join(ROOT, "parity.config.ts"),
  ...packageParityConfigFiles(ROOT),
  join(DIR, "extract-ruby-api.rb"),
];

/** Content key for the Ruby manifest, or null if any input is missing. */
async function railsCacheKey(): Promise<string | null> {
  const inputs = await Promise.all(RAILS_INPUTS.map(fileHash));
  if (inputs.some((h) => h === null)) return null;
  return hashParts(inputs as string[]);
}

/**
 * True when `output/rails-api.json` is already newer than every input the
 * Ruby extractor's mtime gate watches — i.e. this same worktree is warm and
 * Ruby would no-op. We check it before touching the shared cache so the common
 * warm path stays a few stats, not a multi-MB read+rewrite that bumps mtime.
 */
export async function railsOutputFresh(
  railsOut: string,
  inputs: readonly string[] = RAILS_INPUTS,
  root: string = ROOT,
): Promise<boolean> {
  try {
    const outMtime = (await stat(railsOut)).mtimeMs;
    const inMtimes = await Promise.all(inputs.map((p) => stat(p).then((s) => s.mtimeMs)));
    return (
      inMtimes.every((m) => outMtime >= m) && (await packageConfigSetUnchanged(root, railsOut))
    );
  } catch {
    return false;
  }
}

async function isWhole(railsOut: string): Promise<boolean> {
  const body = await readFile(railsOut, "utf-8").catch(() => null);
  if (body === null) return false;
  const { packages } = JSON.parse(body) as { packages: Record<string, unknown> };
  return PACKAGES.every((pkg) => Object.hasOwn(packages, pkg));
}

/**
 * Run the Ruby extractor, but first consult the cross-worktree shared cache.
 * A hit writes `output/rails-api.json` directly (the fresh mtime keeps the Ruby
 * extractor's own mtime gate satisfied) and skips the subprocess; a miss runs
 * Ruby and publishes the result for sibling worktrees.
 */
export async function runRubyExtractShared(cwd: string = ROOT): Promise<void> {
  const railsOut = join(OUTPUT_DIR, "rails-api.json");
  // Warm same-worktree path: local output already current → Ruby would no-op,
  // so skip the shared cache entirely (no redundant read/rewrite of the file).
  const whole = await isWhole(railsOut);
  if (!force && whole && (await railsOutputFresh(railsOut))) return;

  const sharedDir = force ? null : await sharedCacheDir(ROOT, process.env.PARITY_CACHE_DIR);
  const key = sharedDir ? await railsCacheKey() : null;

  if (sharedDir && key) {
    const cached = await readSharedFor(sharedDir, "rails-api", key, ROOT);
    if (cached !== null) {
      await mkdir(OUTPUT_DIR, { recursive: true });
      await writeFile(railsOut, cached);
      process.stdout.write("Rails manifest served from shared cross-worktree cache\n");
      return;
    }
  }

  if (!whole) await rm(railsOut, { force: true });
  await runRubyExtract(cwd);

  if (sharedDir && key) {
    const produced = await readFile(railsOut, "utf-8").catch(() => null);
    if (produced !== null)
      await publishShared(sharedDir, "rails-api", key, produced, basename(ROOT));
  }
}

/** RFC 0208: the `shape` label needs both manifests, so it is stamped once both exist. */
async function labelTsApiShapes(outputDir: string = OUTPUT_DIR): Promise<void> {
  const tsOut = join(outputDir, "ts-api.json");
  const [ts, rails] = await Promise.all(
    [tsOut, join(outputDir, "rails-api.json")].map(async (p) =>
      JSON.parse(await readFile(p, "utf-8")),
    ),
  );
  labelNamingShapes(ts, rails);
  await writeFile(tsOut, JSON.stringify(ts, null, 2));
}

/**
 * `parity api`: fetch, extract both sides and compare, for the
 * `parity.config.ts` nearest `cwd` (default: this checkout).
 *
 * A config other than this checkout's fetches its own `sources` into its own
 * `vendor/`, and is extracted and compared into its own `outputDir` (default
 * `<config root>/parity/output`), uncached: the shared cache is keyed by this
 * checkout's `vendor/sources.ts`.
 */
export async function main(
  argv: string[] = [],
  cwd: string = ROOT,
  outputDir?: string,
): Promise<void> {
  const configFile = await findParityConfig(cwd);
  if (configFile === null) throw new Error(`no parity.config.ts found at or above ${cwd}`);
  const config = await importParityConfig(configFile);
  const configRoot = dirname(configFile);
  if (configRoot !== ROOT) {
    const loaded = {
      root: configRoot,
      packages: config.packages,
      conventions: compileConventions(config),
    };
    const out = outputDir ?? join(configRoot, "parity", "output");
    await runFetch({
      refresh,
      offline: !force && !refresh,
      sources: config.sources,
      vendorDir: join(configRoot, "vendor"),
    });
    await mkdir(out, { recursive: true });
    await Promise.all([
      runRubyExtract(cwd, join(out, "rails-api.json")),
      extractTsApi(
        config.packages.map((pkg) => pkg.name),
        loaded,
        out,
      ),
    ]);
    await labelTsApiShapes(out);
    runCompare(argv, { outputDir: out, ...loaded });
    const manifestRoot = manifestRootOf(config, configRoot, out);
    if (
      buildRailsPrivatesManifest(argv, manifestRoot) !== 0 ||
      buildRailsFileStructureManifest(argv, manifestRoot) !== 0
    )
      process.exitCode = 1;
    return;
  }

  // Phase A — fetch. On warm runs use the offline fast-path (trust the
  // lockfile pins, skip per-source `git rev-parse`); FORCE/REFRESH take the
  // full verifying path. The offline path never rewrites the lockfile, so the
  // ruby extractor's mtime cache gate stays valid.
  await runFetch({
    refresh,
    offline: !force && !refresh,
    sources: config.sources,
    vendorDir: join(configRoot, "vendor"),
  });

  // Phase B — ruby (subprocess) and ts (in-process worker threads) in parallel.
  // Both only need fetch's vendored sources, which Phase A just produced.
  await Promise.all([runRubyExtractShared(cwd), extractTsApi()]);
  await labelTsApiShapes();

  // Phase C — compare needs both extracts; the two manifests need only
  // ruby-api.json. All in-process and synchronous.
  runCompare(argv, { root: configRoot, packages: config.packages });
  if (buildRailsPrivatesManifest(argv) !== 0 || buildRailsFileStructureManifest(argv) !== 0) {
    process.exitCode = 1;
    return;
  }

  // Phase D — prune the shared cache. Best-effort housekeeping: content keys
  // are append-only and CACHE_VERSION bumps orphan whole dirs, so without this
  // the cross-worktree cache grows without bound. Runs after the work so a
  // failure here can never affect the comparison result.
  if (!force) {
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
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? (err.stack ?? err.message) : err);
    process.exit(1);
  });
}
