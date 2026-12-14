/**
 * The Ruby half of the API extraction: `extract-ruby-api.rb` over every
 * vendored lib path, writing `output/rails-api.json`. orchestrate.ts runs it
 * beside the TS extractor; `parity api:deps` runs it alone after a fetch.
 */
import { execFile } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { libEntryFilesManifest, libExtraPathsManifest } from "../../../../vendor/sources.js";
import { findParityConfig, importParityConfig, libPathsFromConfig } from "../config.js";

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

export async function main(_argv: string[] = []): Promise<void> {
  const { runRubyExtractShared } = await import("./orchestrate.js");
  return runRubyExtractShared();
}
