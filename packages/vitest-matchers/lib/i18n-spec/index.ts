import { describe, expect, it } from "vitest";
import { matchers } from "./matchers.js";

export { LocaleFile, type Translations } from "./locale-file.js";
export { matchers, type LocaleFileMatchers } from "./matchers.js";

expect.extend(matchers);

export function aValidLocaleFile(localeFile: string): void {
  describe(localeFile, () => {
    it("is expected to be parseable", async () => {
      await expect(localeFile).toBeParseable();
    });

    it("is expected to have valid pluralization keys", async () => {
      await expect(localeFile).toHaveValidPluralizationKeys();
    });

    it("is expected not to have missing pluralization keys", async () => {
      await expect(localeFile).not.toHaveMissingPluralizationKeys();
    });

    it("is expected to have one top level namespace", async () => {
      await expect(localeFile).toHaveOneTopLevelNamespace();
    });

    it("is expected to be named like top level namespace", async () => {
      await expect(localeFile).toBeNamedLikeTopLevelNamespace();
    });

    it("is expected not to have legacy interpolations", async () => {
      await expect(localeFile).not.toHaveLegacyInterpolations();
    });

    it("is expected to have a valid locale", async () => {
      await expect(localeFile).toHaveAValidLocale();
    });
  });
}
