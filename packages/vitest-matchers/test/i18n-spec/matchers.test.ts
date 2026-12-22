import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { aValidLocaleFile } from "../../lib/i18n-spec/index.js";

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

describe("Valid file", () => {
  aValidLocaleFile(fixture("en.yml"));
});

describe("Invalid files", () => {
  it("expect('spec/fixtures/unparseable.yml').not_to be_parseable", async () => {
    await expect(fixture("unparseable.yml")).not.toBeParseable();
  });

  it("expect('spec/fixtures/invalid_pluralization_keys.yml').not_to have_valid_pluralization_keys", async () => {
    await expect(fixture("invalid_pluralization_keys.yml")).not.toHaveValidPluralizationKeys();
  });

  it("expect('spec/fixtures/multiple_top_levels.yml').not_to have_one_top_level_namespace", async () => {
    await expect(fixture("multiple_top_levels.yml")).not.toHaveOneTopLevelNamespace();
  });

  it("expect('spec/fixtures/multiple_top_levels.yml').not_to be_named_like_top_level_namespace", async () => {
    await expect(fixture("multiple_top_levels.yml")).not.toBeNamedLikeTopLevelNamespace();
  });

  it("expect('spec/fixtures/legacy_interpolations.yml').to have_legacy_interpolations", async () => {
    await expect(fixture("legacy_interpolations.yml")).toHaveLegacyInterpolations();
  });

  it("expect('spec/fixtures/invalid_locale.yml').not_to have_a_valid_locale", async () => {
    await expect(fixture("invalid_locale.yml")).not.toHaveAValidLocale();
  });

  it("expect('spec/fixtures/not_subset.yml').not_to be_a_subset_of 'spec/fixtures/en.yml'", async () => {
    await expect(fixture("not_subset.yml")).not.toBeASubsetOf(fixture("en.yml"));
  });

  it("expect('spec/fixtures/missing_pluralization_keys.yml').to have_missing_pluralization_keys", async () => {
    await expect(fixture("missing_pluralization_keys.yml")).toHaveMissingPluralizationKeys();
  });
});

describe("Translated files", () => {
  describe("spec/fixtures/fr.yml", () => {
    it("is expected to be_a_subset_of 'spec/fixtures/en.yml'", async () => {
      await expect(fixture("fr.yml")).toBeASubsetOf(fixture("en.yml"));
    });
  });

  describe("spec/fixtures/es.yml", () => {
    it("is expected to be_a_subset_of 'spec/fixtures/en.yml'", async () => {
      await expect(fixture("es.yml")).toBeASubsetOf(fixture("en.yml"));
    });
  });
});
