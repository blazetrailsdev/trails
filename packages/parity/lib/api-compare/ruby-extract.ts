/**
 * The Ruby half of the API extraction: `extract-ruby-api.rb` over every
 * vendored lib path, writing `output/rails-api.json`. orchestrate.ts runs it
 * beside the TS extractor; `parity api:deps` runs it alone after a fetch.
 */
import { execFile } from "node:child_process";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { libEntryFilesManifest, libExtraPathsManifest } from "../../../../vendor/sources.js";
import {
  fileHash,
  hashParts,
  publishShared,
  readSharedFor,
  sharedCacheDir,
} from "@blazetrails/parity/shared-cache";
import {
  findParityConfig,
  importParityConfig,
  libPathsFromConfig,
  packageConfigSetUnchanged,
  packageParityConfigFiles,
} from "../config.js";
import { PACKAGES } from "./config.js";

export const description = "run the Ruby API extractor over the vendored sources";

const execFileAsync = promisify(execFile);

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(DIR, "../../../..");

/**
 * Runs the extractor over the packages of the `parity.config.ts` nearest
 * `cwd`, writing `outputPath` (default `output/rails-api.json`).
 */
export async function runRubyExtract(cwd: string = ROOT, outputPath?: string): Promise<void> {
  const configFile = await findParityConfig(cwd);
  if (configFile === null) throw new Error(`no parity.config.ts found at or above ${cwd}`);
  const config = await importParityConfig(configFile);
  const configRoot = dirname(configFile);
  const vendorDir = join(configRoot, "vendor");
  const { stdout, stderr } = await execFileAsync("ruby", [join(DIR, "extract-ruby-api.rb")], {
    env: {
      ...process.env,
      LIB_PATHS_JSON: JSON.stringify(libPathsFromConfig(config, configRoot)),
      LIB_ENTRY_FILES_JSON: JSON.stringify(libEntryFilesManifest(config.sources, vendorDir)),
      LIB_EXTRA_PATHS_JSON: JSON.stringify(libExtraPathsManifest(config.sources, vendorDir)),
      PARITY_CONFIG_PATH: configFile,
      VENDOR_ROOT: vendorDir,
      ...(config.sources.length === 0
        ? {}
        : { LOCKFILE_PATH: join(configRoot, "vendor/sources.lock.json") }),
      ...(outputPath === undefined ? {} : { RUBY_API_OUTPUT_PATH: outputPath }),
    },
    maxBuffer: 64 * 1024 * 1024,
  });
  if (stdout) process.stdout.write(stdout);
  if (stderr) process.stderr.write(stderr);
}

const force = process.env.API_COMPARE_FORCE === "1";
const OUTPUT_DIR = join(DIR, "output");

// The inputs the Ruby extractor's mtime gate watches: the lockfile
// (re-fetch), sources.ts (registry edits), parity.config.ts (package Ruby
// roots) with each package's own config, and the extractor script
// (output-shape changes). The shared cache keys on their CONTENT instead, so a
// key computed in one worktree matches another's.
const RAILS_INPUTS = [
  join(ROOT, "vendor/sources.lock.json"),
  join(ROOT, "vendor/sources.ts"),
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
 * Ruby and publishes the result for sibling worktrees. A manifest a scoped run
 * (`scripts/ci/scoped-comparison.sh`) left is not current, whatever its mtime.
 */
export async function runRubyExtractShared(cwd: string = ROOT): Promise<void> {
  const railsOut = join(OUTPUT_DIR, "rails-api.json");
  // Warm same-worktree path: local output already current → Ruby would no-op,
  // so skip the shared cache entirely (no redundant read/rewrite of the file).
  if (!force && (await railsOutputFresh(railsOut)) && (await isWhole(railsOut))) return;

  const sharedDir = force ? null : await sharedCacheDir(ROOT);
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

  if (!(await isWhole(railsOut))) await rm(railsOut, { force: true });
  await runRubyExtract(cwd);

  if (sharedDir && key) {
    const produced = await readFile(railsOut, "utf-8").catch(() => null);
    if (produced !== null)
      await publishShared(sharedDir, "rails-api", key, produced, basename(ROOT));
  }
}

export function main(_argv: string[] = []): Promise<void> {
  return runRubyExtractShared();
}
