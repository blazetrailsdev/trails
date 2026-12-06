import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { format, resolveConfig } from "prettier";
import { generate, TABLES_RB } from "./generate-unicode-normalize-tables.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODULE = path.join(REPO_ROOT, "packages/ruby-compat/lib/unicode-normalize/tables.ts");
const HAS_RUBY = await promisify(execFile)("ruby", ["-v"]).then(
  () => true,
  () => false,
);

describe("generate-unicode-normalize-tables", () => {
  it.skipIf(!HAS_RUBY || !existsSync(path.join(REPO_ROOT, TABLES_RB)))(
    "still produces the committed tables.ts",
    async () => {
      const options = await resolveConfig(MODULE);
      const regenerated = await format(await generate(), { ...options, filepath: MODULE });
      expect(regenerated).toBe(await readFile(MODULE, "utf8"));
    },
    60_000,
  );
});
