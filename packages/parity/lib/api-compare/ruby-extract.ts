/**
 * The Ruby half of the API extraction: `extract-ruby-api.rb` over every
 * vendored lib path, writing `output/rails-api.json`. orchestrate.ts runs it
 * beside the TS extractor; `parity api:deps` runs it alone after a fetch.
 */
import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { importParityConfig, libPathsFromConfig, requireParityConfig } from "../config.js";
import { extractionCacheEnv } from "../extraction-cache.js";
import { OUTPUT_DIR } from "./config.js";
import { vendoredTree } from "../vendored-sources.js";
import { ROOT_DIR as ROOT } from "../root.js";

export const description = "run the Ruby API extractor over the vendored sources";

const execFileAsync = promisify(execFile);

const DIR = dirname(fileURLToPath(import.meta.url));

/**
 * Runs the extractor over the packages of the `parity.config.ts` nearest
 * `cwd`, writing `outputPath` (default `output/rails-api.json`).
 */
export async function runRubyExtract(cwd: string = ROOT, outputPath?: string): Promise<void> {
  const configFile = await requireParityConfig(cwd);
  const config = await importParityConfig(configFile);
  const configRoot = dirname(configFile);
  const vendorDir = join(configRoot, "vendor");
  const tree = vendoredTree(config.sources, vendorDir);
  const paths = {
    dirs: libPathsFromConfig(config, configRoot),
    entryFiles: tree.libEntryFilesManifest(),
    extraPaths: tree.libExtraPathsManifest(),
  };
  const { stdout, stderr } = await execFileAsync("ruby", [join(DIR, "extract-ruby-api.rb")], {
    env: {
      ...process.env,
      LIB_PATHS_JSON: JSON.stringify(paths.dirs),
      LIB_ENTRY_FILES_JSON: JSON.stringify(paths.entryFiles),
      LIB_EXTRA_PATHS_JSON: JSON.stringify(paths.extraPaths),
      PARITY_CONFIG_PATH: configFile,
      VENDOR_ROOT: vendorDir,
      API_COMPARE_OUTPUT_DIR: OUTPUT_DIR,
      ...(config.sources.length === 0
        ? {}
        : { LOCKFILE_PATH: join(configRoot, "vendor/sources.lock.json") }),
      ...(configRoot === ROOT ? await extractionCacheEnv("rails-api", paths) : {}),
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
