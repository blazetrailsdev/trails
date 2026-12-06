import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import { generate } from "./generate-unicode-normalize-tables.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODULE = path.join(REPO_ROOT, "packages/ruby-compat/lib/unicode-normalize/tables.ts");

describe("generate-unicode-normalize-tables", () => {
  it("still produces the committed tables.ts", async () => {
    const options = await resolveConfig(MODULE);
    const regenerated = await format(await generate(), { ...options, filepath: MODULE });
    expect(regenerated).toBe(await readFile(MODULE, "utf8"));
  }, 60_000);
});
