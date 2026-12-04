/**
 * The Ruby half of the API extraction: `extract-ruby-api.rb` over every
 * vendored lib path, writing `output/rails-api.json`. orchestrate.ts runs it
 * beside the TS extractor; `parity api:deps` runs it alone after a fetch.
 */
import { execFile } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import {
  libEntryFilesManifest,
  libExtraPathsManifest,
  libPathsManifest,
} from "../../../../vendor/sources.js";

export const description = "run the Ruby API extractor over the vendored sources";

const execFileAsync = promisify(execFile);

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(DIR, "../../../..");

export async function runRubyExtract(): Promise<void> {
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

export function main(_argv: string[] = []): Promise<void> {
  return runRubyExtract();
}
