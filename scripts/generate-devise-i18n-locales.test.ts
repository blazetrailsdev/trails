import { describe, expect, it } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { generate, OUT, SRC } from "./generate-devise-i18n-locales.js";

describe("generate-devise-i18n-locales", () => {
  it("reproduces the committed locale modules", async () => {
    const modules = await generate(SRC);
    const committed = (await readdir(OUT)).sort();
    expect([...modules.keys()].map((locale) => `${locale}.ts`)).toEqual(committed);
    for (const [locale, code] of modules) {
      expect(code, locale).toBe(await readFile(path.join(OUT, `${locale}.ts`), "utf8"));
    }
  }, 60_000);
});
