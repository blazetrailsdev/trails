/**
 * The Ruby side of the fact index (RFC 0285 § 1): runs the existing `.rb`
 * extractors unchanged and re-shapes what they write into facts, keyed by
 * Ruby source file.
 *
 * `extract-ruby-api.rb` is pointed at a private output path through its own
 * `RUBY_API_OUTPUT_PATH`, which also skips its mtime gate. `extract-ruby-tests.rb`
 * writes to a fixed `OUTPUT_DIR`; it is `require`d and its `run` called after
 * that constant is re-seated, so neither script is edited and neither touches
 * the manifests `parity:*` reads.
 */
import { execFile } from "child_process";
import { mkdtemp, readFile, rm } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";
import { fileURLToPath } from "url";

import { runRubyExtract } from "../../api-compare/ruby-extract.js";
import type { TestManifest } from "@blazetrails/app-parity/test-compare/types";
import type { ApiManifest } from "../../types.js";
import type { Fact } from "../index/facts.js";
import { rubyManifestFacts } from "../index/from-manifests.js";

const TESTS_EXTRACTOR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../test-compare/extract-ruby-tests.rb",
);

const RUN_TESTS_INTO = [
  'ENV["TEST_PATHS_JSON"] = ARGV.shift',
  "dir = ARGV.shift",
  "require ARGV.shift",
  "Object.send(:remove_const, :OUTPUT_DIR)",
  "OUTPUT_DIR = dir",
  "run",
].join("; ");

function runRubyTestsExtract(testPaths: Record<string, string>, out: string, cwd: string) {
  return new Promise<void>((resolve, reject) => {
    execFile(
      "ruby",
      ["-e", RUN_TESTS_INTO, JSON.stringify(testPaths), out, TESTS_EXTRACTOR],
      { cwd, maxBuffer: 64 * 1024 * 1024 },
      (error, _stdout, stderr) => {
        if (error) reject(new Error(`extract-ruby-tests.rb exited ${error.code}: ${stderr}`));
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
  const configRoot = path.dirname(configFile);
  const out = await mkdtemp(path.join(tmpdir(), "parity-ruby-facts-"));
  try {
    const apiPath = path.join(out, "rails-api.json");
    const withTests = Object.keys(testPaths).length > 0;
    for (const result of await Promise.allSettled([
      runRubyExtract(configRoot, apiPath),
      withTests ? runRubyTestsExtract(testPaths, out, configRoot) : undefined,
    ])) {
      if (result.status === "rejected") throw result.reason;
    }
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
