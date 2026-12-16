import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("lint-staged-eslint", () => {
  it("keeps a disable directive for a type-aware rule it turns off", async () => {
    const file = path.join(REPO_ROOT, "scripts", `lint-staged-eslint-probe-${Date.now()}.ts`);
    const text = [
      "export async function probe(): Promise<void> {}",
      "// eslint-disable-next-line @typescript-eslint/no-misused-promises",
      "export const used = [1].forEach(probe);",
      "",
    ].join("\n");
    await writeFile(file, text);
    try {
      await promisify(execFile)("node", ["scripts/lint-staged-eslint.mjs", file], {
        cwd: REPO_ROOT,
      }).catch(() => undefined);
      expect(await readFile(file, "utf8")).toBe(text);
    } finally {
      await rm(file, { force: true });
    }
  }, 120_000);
});
