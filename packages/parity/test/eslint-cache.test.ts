import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { describe, it, expect, vi } from "vitest";
import { BASE_INPUTS, cacheKey, generatedInputs, lintInputs } from "../lib/eslint-cache.js";
import { ROOT_DIR } from "../lib/output-dir.js";

describe("eslint-cache", () => {
  it("keys a linted package by its own files and its dependencies' sources", async () => {
    const inputs = await lintInputs(["--max-warnings", "0", "packages/arel/lib"]);
    expect(inputs).toEqual(
      expect.arrayContaining([
        "packages/arel/lib",
        "packages/activemodel/lib",
        "packages/ruby-compat/lib",
      ]),
    );
    expect(inputs).not.toContain("--max-warnings");
  });

  it("keys a test directory by its package's dev dependencies", async () => {
    expect(await lintInputs(["packages/globalid/test"])).toContain("packages/activemodel/lib");
  });

  it("keys an untyped gate by no linted path, so an edit re-lints only that file", async () => {
    const args = ["--config", "packages/parity/eslint/rails-private-jsdoc.config.mjs", "packages"];
    expect(await lintInputs(args)).toEqual([]);
  });

  it("keys an untyped gate by the one manifest it reads, not by those still being written", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "eslint-cache-"));
    const args = ["--config", "x.mjs", "packages"];
    vi.stubEnv("PARITY_OUTPUT_DIR", root);
    try {
      expect(await generatedInputs(args)).toEqual([]);
      const manifest = path.join(root, "eslint", "rails-private-methods.json");
      await fs.mkdir(path.dirname(manifest));
      await fs.writeFile(manifest, "{}");
      await fs.writeFile(path.join(root, "eslint", "rails-test-names.json"), "{}");
      expect(await generatedInputs(args)).toEqual([manifest]);
    } finally {
      vi.unstubAllEnvs();
      await fs.rm(root, { recursive: true, force: true });
    }
    expect(await lintInputs(["packages/arel/lib"])).toContain("packages/*/tsconfig*.json");
    expect(BASE_INPUTS).not.toContain("packages/*/tsconfig*.json");
  });

  it("names a different cache when a generated input is added", async () => {
    const generated = [path.join(ROOT_DIR, "package.json")];
    expect(await cacheKey(BASE_INPUTS, generated)).not.toBe(await cacheKey(BASE_INPUTS));
  });

  it("leaves out the staging file of a manifest another gate is writing", async () => {
    const base = await cacheKey(BASE_INPUTS);
    const staged = path.join(
      ROOT_DIR,
      "packages/parity/eslint",
      "eslint-cache-test.json.0b9f6f0e-5d0c-4f0e-9a55-3c1b7c2f4d11.1.tmp.json",
    );
    await fs.writeFile(staged, "{}");
    try {
      expect(await cacheKey(BASE_INPUTS)).toBe(base);
    } finally {
      await fs.rm(staged, { force: true });
    }
    expect(await cacheKey(BASE_INPUTS, [staged])).toBe(base);
  });

  it("raises for a missing file that is not a staging file", async () => {
    const missing = path.join(ROOT_DIR, "packages/parity/eslint", "missing.json");
    await expect(cacheKey(BASE_INPUTS, [missing])).rejects.toThrow(/ENOENT/);
  });

  it("names a different cache when an input changes", async () => {
    const base = await cacheKey(BASE_INPUTS);
    expect(base).toMatch(/^[0-9a-f]{16}$/);
    expect(await cacheKey(BASE_INPUTS)).toBe(base);
    expect(await cacheKey([...BASE_INPUTS, "packages/date/lib"])).not.toBe(base);
  });

  it("keys parity lib code but not its JSON ledgers", async () => {
    const { execFile } = await import("child_process");
    const { promisify } = await import("util");
    const { stdout } = await promisify(execFile)("git", ["ls-files", "--", ...BASE_INPUTS], {
      cwd: ROOT_DIR,
      maxBuffer: 1 << 28,
    });
    const files = stdout.split("\n");
    expect(files).toContain("packages/parity/lib/eslint-cache.ts");
    expect(files).not.toContain("packages/parity/lib/guards.json");
  });

  it("names a different cache when a vendored Ruby version is fetched", async () => {
    const dir = path.join(ROOT_DIR, "vendor/ruby", "v0.0.0-eslint-cache-test");
    const before = await cacheKey(BASE_INPUTS);
    await fs.mkdir(dir, { recursive: true });
    try {
      expect(await cacheKey(BASE_INPUTS)).not.toBe(before);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
