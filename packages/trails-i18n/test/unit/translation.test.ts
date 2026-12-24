import { describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import "@blazetrails/vitest-matchers/i18n-spec";
import "./matchers/have-keys-for-restrict-dependent-destroy-matcher.js";
import "./matchers/have-missing-particular-pluralization-keys-matcher.js";

const LOCALE = File.expandPath("../../lib/rails/locale", import.meta.dirname);

for (const localeFile of Dir.glob(File.join(LOCALE, "*.ts"))) {
  if (localeFile === File.join(LOCALE, "es-419.ts")) continue;
  describe(`a trails-i18n rails/locale/${File.basename(localeFile)} locale file`, () => {
    it("is expected to be_parseable", async () => {
      await expect(localeFile).toBeParseable();
    });

    it("is expected to have_valid_pluralization_keys", async () => {
      await expect(localeFile).toHaveValidPluralizationKeys();
    });

    it("is expected to have_one_top_level_namespace", async () => {
      await expect(localeFile).toHaveOneTopLevelNamespace();
    });

    it("is expected to be_named_like_top_level_namespace", async () => {
      await expect(localeFile).toBeNamedLikeTopLevelNamespace();
    });

    it("is expected not to have_legacy_interpolations", async () => {
      await expect(localeFile).not.toHaveLegacyInterpolations();
    });

    it("is expected to be_a_subset_of('rails/locale/en.yml')", async () => {
      await expect(localeFile).toBeASubsetOf(File.join(LOCALE, "en.ts"));
    });

    it("is expected not to have_missing_particular_pluralization_keys", async () => {
      await expect(localeFile).not.toHaveMissingParticularPluralizationKeys();
    });

    it("is expected to have_keys_for_restrict_dependent_destroy", async () => {
      await expect(localeFile).toHaveKeysForRestrictDependentDestroy();
    });
  });
}

describe("a trails-i18n rails/locale/es-419.yml locale file", () => {
  const subject = File.join(LOCALE, "es-419.ts");

  it("is expected to be_parseable", async () => {
    await expect(subject).toBeParseable();
  });

  it("is expected to have_valid_pluralization_keys", async () => {
    await expect(subject).toHaveValidPluralizationKeys();
  });

  it("is expected not to have_missing_pluralization_keys", async () => {
    await expect(subject).not.toHaveMissingPluralizationKeys();
  });

  it("is expected to have_one_top_level_namespace", async () => {
    await expect(subject).toHaveOneTopLevelNamespace();
  });

  it("is expected to be_named_like_top_level_namespace", async () => {
    await expect(subject).toBeNamedLikeTopLevelNamespace();
  });

  it("is expected not to have_legacy_interpolations", async () => {
    await expect(subject).not.toHaveLegacyInterpolations();
  });

  it("is expected to have_a_valid_locale", async () => {
    await expect(subject).toHaveAValidLocale();
  });
});
