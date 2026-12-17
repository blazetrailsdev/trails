import { execFile } from "child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";
import { promisify } from "util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROOT_DIR, generatedManifestDir, outputDir } from "../lib/output-dir.js";

const run = promisify(execFile);
const API = path.join(ROOT_DIR, "packages/parity/lib/api-compare");
const TESTS = path.join(ROOT_DIR, "packages/parity/lib/test-compare");

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("outputDir", () => {
  it("is each tool's own output directory by default", () => {
    vi.stubEnv("PARITY_OUTPUT_DIR", "");
    expect(outputDir("api-compare")).toBe(path.join(API, "output"));
    expect(outputDir("test-compare")).toBe(path.join(TESTS, "output"));
    expect(generatedManifestDir("/repo/eslint")).toBe("/repo/eslint");
  });

  it("moves under PARITY_OUTPUT_DIR, but only for this checkout", () => {
    vi.stubEnv("PARITY_OUTPUT_DIR", "/out/thor");
    expect(outputDir("api-compare")).toBe("/out/thor/api-compare");
    expect(outputDir("test-compare", "/other")).toBe(
      "/other/packages/parity/lib/test-compare/output",
    );
    expect(generatedManifestDir("/repo/eslint")).toBe("/out/thor/eslint");
  });

  it("refuses a relative directory, which each step would resolve from its own cwd", () => {
    vi.stubEnv("PARITY_OUTPUT_DIR", "out");
    expect(() => outputDir("api-compare")).toThrow(/must be absolute/);
  });
});

describe("two scoped runs at once", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "parity-output-dir-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function extract(pkg: string): Promise<string[][]> {
    const ruby = path.join(root, "ruby", pkg);
    const out = path.join(root, "out", pkg);
    await mkdir(ruby, { recursive: true });
    await writeFile(path.join(ruby, "a_test.rb"), "class ATest\n  def test_a; end\nend\n");
    const env = {
      ...process.env,
      PARITY_OUTPUT_DIR: out,
      API_COMPARE_FORCE: "1",
      LIB_PATHS_JSON: JSON.stringify({ [pkg]: ruby }),
      LIB_ENTRY_FILES_JSON: "{}",
      LIB_EXTRA_PATHS_JSON: "{}",
      TEST_PATHS_JSON: JSON.stringify({ [pkg]: ruby }),
      LOCKFILE_PATH: path.join(ROOT_DIR, "vendor/sources.lock.json"),
      PARITY_CONFIG_PATH: path.join(ROOT_DIR, "parity.config.ts"),
    };
    await run("ruby", [path.join(API, "extract-ruby-api.rb")], { cwd: ROOT_DIR, env });
    await run("ruby", [path.join(TESTS, "extract-ruby-tests.rb")], { cwd: ROOT_DIR, env });
    await run("pnpm", ["exec", "tsx", path.join(TESTS, "extract-ts-tests.ts"), "--package", pkg], {
      cwd: ROOT_DIR,
      env,
    });
    return Promise.all(
      [
        "api-compare/rails-api.json",
        "test-compare/rails-tests.json",
        "test-compare/ts-tests.json",
      ].map(async (file) =>
        Object.keys(
          (JSON.parse(await readFile(path.join(out, file), "utf8")) as { packages: object })
            .packages,
        ),
      ),
    );
  }

  it("each leave manifests that hold only their own package", async () => {
    const [thor, rake] = await Promise.all([extract("thor"), extract("rake")]);
    expect(thor).toEqual([["thor"], ["thor"], ["thor"]]);
    expect(rake).toEqual([["rake"], ["rake"], ["rake"]]);
  }, 120_000);
});
