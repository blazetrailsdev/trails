import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { aValidLocaleFile } from "../../lib/i18n-spec/index.js";

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

describe("Valid file", () => {
  aValidLocaleFile(fixture("en.yml"));
  aValidLocaleFile(fixture("pt-BR.ts"));
});

describe("Invalid files", () => {
  it("unparseable.yml is not parseable", async () => {
    await expect(fixture("unparseable.yml")).not.toBeParseable();
    await expect(expect(fixture("unparseable.yml")).toBeParseable()).rejects.toThrow(
      /unparseable\.yml to be parseable but got :\n- /,
    );
  });

  it("invalid_pluralization_keys.yml does not have valid pluralization keys", async () => {
    const file = fixture("invalid_pluralization_keys.yml");
    await expect(file).not.toHaveValidPluralizationKeys();
    await expect(expect(file).toHaveValidPluralizationKeys()).rejects.toThrow(
      "in the following namespaces :\n- en.cats",
    );
  });

  it("multiple_top_levels.yml does not have one top level namespace", async () => {
    await expect(fixture("multiple_top_levels.yml")).not.toHaveOneTopLevelNamespace();
  });

  it("multiple_top_levels.yml is not named like top level namespace", async () => {
    await expect(fixture("multiple_top_levels.yml")).not.toBeNamedLikeTopLevelNamespace();
  });

  it("legacy_interpolations.yml has legacy interpolations", async () => {
    await expect(fixture("legacy_interpolations.yml")).toHaveLegacyInterpolations();
  });

  it("invalid_locale.yml does not have a valid locale", async () => {
    await expect(fixture("invalid_locale.yml")).not.toHaveAValidLocale();
  });

  it("not_subset.yml is not a subset of en.yml", async () => {
    await expect(fixture("not_subset.yml")).not.toBeASubsetOf(fixture("en.yml"));
    await expect(
      expect(fixture("not_subset.yml")).toBeASubsetOf(fixture("en.yml")),
    ).rejects.toThrow("to not include :\n- dogs\n- itteh.bitteh.ceiling.doggeh");
  });

  it("missing_pluralization_keys.yml has missing pluralization keys", async () => {
    const file = fixture("missing_pluralization_keys.yml");
    await expect(file).toHaveMissingPluralizationKeys();
    await expect(expect(file).not.toHaveMissingPluralizationKeys()).rejects.toThrow(
      "the following pluralization keys :\n- ru.cats.few\n- ru.cats.many",
    );
  });
});

describe("Translated files", () => {
  it("fr.yml is a complete translation and a subset of en.yml", async () => {
    await expect(fixture("fr.yml")).toBeASubsetOf(fixture("en.yml"));
    await expect(fixture("fr.yml")).toBeACompleteTranslationOf(fixture("en.yml"));
  });

  it("es.yml is a subset but not a complete translation of en.yml", async () => {
    await expect(fixture("es.yml")).toBeASubsetOf(fixture("en.yml"));
    await expect(fixture("es.yml")).not.toBeACompleteTranslationOf(fixture("en.yml"));
    await expect(
      expect(fixture("es.yml")).toBeACompleteTranslationOf(fixture("en.yml")),
    ).rejects.toThrow("es.yml to include :\n- hello");
  });
});
