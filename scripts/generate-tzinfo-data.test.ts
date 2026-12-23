import { describe, expect, it } from "vitest";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as prettier from "prettier";
import { generate } from "./generate-tzinfo-data.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(REPO_ROOT, "vendor", "tzinfo", "v2.0.6", "test", "tzinfo-data2");
const COMMITTED = path.join(REPO_ROOT, "packages", "tzinfo", "test", "tzinfo-data2");

async function tsFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((e) => e.isFile() && e.name.endsWith(".ts"))
    .map((e) => path.relative(dir, path.join(e.parentPath, e.name)))
    .sort();
}

describe("generate-tzinfo-data", () => {
  it("reproduces the committed tzinfo-data2 fixtures", async () => {
    const out = await mkdtemp(path.join(tmpdir(), "tzinfo-data2-"));
    try {
      await generate(SRC, out, "tzinfo-data2");
      const generated = await tsFiles(out);
      expect(generated).toEqual(await tsFiles(COMMITTED));
      for (const rel of generated) {
        const target = path.join(COMMITTED, rel);
        const options = await prettier.resolveConfig(target);
        const formatted = await prettier.format(await readFile(path.join(out, rel), "utf8"), {
          ...options,
          filepath: target,
        });
        expect(formatted, rel).toBe(await readFile(target, "utf8"));
      }
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  }, 60_000);

  it("replaces the last run's files in place and removes those it no longer writes", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "tzinfo-data2-"));
    const out = path.join(dir, "tzinfo-data");
    try {
      const written = await generate(SRC, out, null, "js");
      const loadPath = path.join(out, "load-path.js");
      const text = await readFile(loadPath, "utf8");
      await writeFile(loadPath, "stale");
      await writeFile(path.join(out, "gone.js"), "stale");
      expect(await generate(SRC, out, null, "js")).toEqual(written);
      expect(await readFile(loadPath, "utf8")).toBe(text);
      const files = await readdir(dir, { withFileTypes: true, recursive: true });
      expect(
        files
          .filter((e) => e.isFile())
          .map((e) => path.join(e.parentPath, e.name))
          .sort(),
      ).toEqual(written);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
