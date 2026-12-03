import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import { generate, NAME2CTYPE } from "./generate-onigmo-ctype.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODULE = path.join(REPO_ROOT, "packages/ruby-compat/lib/onigmo-ctype.ts");

describe("generate-onigmo-ctype", () => {
  it.skipIf(!existsSync(path.join(REPO_ROOT, NAME2CTYPE)))(
    "still produces the committed onigmo-ctype.ts",
    async () => {
      const options = await resolveConfig(MODULE);
      const regenerated = await format(await generate(), { ...options, filepath: MODULE });
      expect(regenerated).toBe(await readFile(MODULE, "utf8"));
    },
  );
});
