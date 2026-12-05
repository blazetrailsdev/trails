import { mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { loadParityConfig } from "../../lib/config.js";
import { main as compare } from "../../lib/api-compare/compare.js";
import { extractPackage } from "../../lib/api-compare/extract-ts-api.js";
import { runRubyExtract } from "../../lib/api-compare/ruby-extract.js";

const FIXTURE = path.join(import.meta.dirname, "../fixtures/parity-config");

describe("parity api over a loaded config root", () => {
  let outputDir: string;

  beforeAll(async () => {
    outputDir = await mkdtemp(path.join(tmpdir(), "parity-config-root-"));
  });

  afterAll(async () => {
    await rm(outputDir, { recursive: true, force: true });
  });

  it("compares the fixture gem against its port", async () => {
    const config = await loadParityConfig(FIXTURE);
    await runRubyExtract(FIXTURE, path.join(outputDir, "rails-api.json"));
    const packages = Object.fromEntries(
      config.packages.map((pkg) => [
        pkg.name,
        extractPackage(pkg.name, path.join(FIXTURE, pkg.tsRoot)).package,
      ]),
    );
    await writeFile(
      path.join(outputDir, "ts-api.json"),
      JSON.stringify({ source: "typescript", generatedAt: "", packages }),
    );

    compare([], { outputDir, root: FIXTURE, packages: config.packages });

    const { results } = JSON.parse(
      await readFile(path.join(outputDir, "api-comparison.json"), "utf-8"),
    ) as {
      results: {
        package: string;
        matched: number;
        missing: number;
        totalFiles: number;
        filesExist: number;
      }[];
    };
    expect(results).toEqual([
      expect.objectContaining({
        package: "fixture-gem",
        matched: 3,
        missing: 0,
        totalFiles: 2,
        filesExist: 2,
      }),
    ]);
  }, 60_000);
});
