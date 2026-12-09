/**
 * The Ruby side of the fact index (RFC 0285 § 1): runs the existing `.rb`
 * extractors unchanged and re-shapes what they write into facts, keyed by
 * Ruby source file.
 *
 * `extract-ruby-api.rb` is pointed at a private output path through its own
 * `RUBY_API_OUTPUT_PATH`, which also skips its mtime gate. `extract-ruby-tests.rb`
 * writes to a fixed `OUTPUT_DIR`; it is `require`d and its `run` called after
 * that constant is re-seated, so neither script is edited and neither touches
 * the manifests `parity:*` reads. The environment is passed through `env(1)`,
 * so the child inherits the caller's and nothing here reads `process`.
 */
import { execFile } from "child_process";
import { mkdtemp, readFile, rm } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";
import { fileURLToPath } from "url";

import { libEntryFilesManifest, libExtraPathsManifest } from "../../../../../vendor/sources.js";
import { importParityConfig, libPathsFromConfig } from "../../config.js";
import type { TestManifest } from "../../test-compare/types.js";
import type { ApiManifest } from "../../types.js";
import type { Fact } from "../index/facts.js";
import { rubyManifestFacts } from "../index/from-manifests.js";

const LIB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const API_EXTRACTOR = path.join(LIB, "api-compare/extract-ruby-api.rb");
const TESTS_EXTRACTOR = path.join(LIB, "test-compare/extract-ruby-tests.rb");

const RUN_TESTS_INTO = [
  "dir = ARGV.shift",
  "require ARGV.shift",
  "Object.send(:remove_const, :OUTPUT_DIR)",
  "OUTPUT_DIR = dir",
  "run",
].join("; ");

function ruby(vars: Record<string, string>, args: string[], cwd: string): Promise<void> {
  const assignments = Object.entries(vars).map(([k, v]) => `${k}=${v}`);
  return new Promise((resolve, reject) => {
    execFile(
      "env",
      [...assignments, "ruby", ...args],
      { cwd, maxBuffer: 64 * 1024 * 1024 },
      (error, _stdout, stderr) => {
        if (error) reject(new Error(`${args.at(-1)}: ${error.message}\n${stderr}`));
        else resolve();
      },
    );
  });
}

export interface RubyExtraction {
  /** Every fact, in the order `rubyManifestFacts` derives them. */
  facts: Fact[];
  /** The same facts keyed `package:file`, the Ruby source file relative to its root. */
  byFile: Map<string, Fact[]>;
}

/**
 * Runs both Ruby extractors over the packages of the `parity.config.ts` at
 * `configFile`. `testPaths` is `TEST_PATHS_JSON` (package → absolute Ruby
 * test directory, `testPathsManifest()` for the repo root); with none, only
 * the API extractor runs and there are no `test` facts.
 */
export async function extractRubyFacts(
  configFile: string,
  testPaths: Record<string, string> = {},
): Promise<RubyExtraction> {
  const config = await importParityConfig(configFile);
  const configRoot = path.dirname(configFile);
  const vendorDir = path.join(configRoot, "vendor");
  const out = await mkdtemp(path.join(tmpdir(), "parity-ruby-facts-"));
  try {
    const apiPath = path.join(out, "rails-api.json");
    const withTests = Object.keys(testPaths).length > 0;
    await Promise.all([
      ruby(
        {
          LIB_PATHS_JSON: JSON.stringify(libPathsFromConfig(config, configRoot)),
          LIB_ENTRY_FILES_JSON: JSON.stringify(libEntryFilesManifest(config.sources, vendorDir)),
          LIB_EXTRA_PATHS_JSON: JSON.stringify(libExtraPathsManifest(config.sources, vendorDir)),
          PARITY_CONFIG_PATH: configFile,
          VENDOR_ROOT: vendorDir,
          ...(config.sources.length === 0
            ? {}
            : { LOCKFILE_PATH: path.join(vendorDir, "sources.lock.json") }),
          RUBY_API_OUTPUT_PATH: apiPath,
        },
        [API_EXTRACTOR],
        configRoot,
      ),
      withTests
        ? ruby(
            { TEST_PATHS_JSON: JSON.stringify(testPaths) },
            ["-e", RUN_TESTS_INTO, out, TESTS_EXTRACTOR],
            configRoot,
          )
        : undefined,
    ]);
    const api = JSON.parse(await readFile(apiPath, "utf-8")) as ApiManifest;
    const tests = withTests
      ? (JSON.parse(await readFile(path.join(out, "rails-tests.json"), "utf-8")) as TestManifest)
      : undefined;
    const facts = rubyManifestFacts(api, tests);
    const byFile = new Map<string, Fact[]>();
    for (const fact of facts) {
      const key = `${fact.package}:${fact.file}`;
      const bucket = byFile.get(key);
      if (bucket) bucket.push(fact);
      else byFile.set(key, [fact]);
    }
    return { facts, byFile };
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}
