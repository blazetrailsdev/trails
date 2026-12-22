import { describe, expect, it } from "vitest";
import { LocaleFile } from "../../lib/i18n-spec/index.js";
import { Tag } from "../../lib/iso/subtags.js";

function localeFileWithContent(content: string): LocaleFile {
  const localeFile = new LocaleFile("test.yml");
  localeFile.content = () => content;
  return localeFile;
}

describe("I18nSpec::LocaleFile", () => {
  describe("#locale_code", () => {
    it("returns the first key of the file", async () => {
      const localeFile = localeFileWithContent("pt-BR:\n  hello: world");
      expect(await localeFile.localeCode()).toEqual("pt-BR");
    });
  });

  describe("#locale", () => {
    it("returns an ISO::Tag based on the locale_code", async () => {
      const locale = await localeFileWithContent("pt-BR:\n  hello: world").locale();
      expect(locale).toBeInstanceOf(Tag);
      expect(locale.language!.code).toEqual("pt");
      expect(locale.region!.code).toEqual("BR");
    });

    it("identifies a UN M49 region", async () => {
      const locale = await localeFileWithContent("es-419:\n  hello: world").locale();
      expect(locale.region!.code).toEqual("419");
      expect(locale.isValid()).toBe(true);
    });
  });

  describe("#is_parseable?", () => {
    it("returns true when YAML is parseable", async () => {
      expect(await localeFileWithContent("en:\n  hello: world").isParseable()).toBe(true);
    });

    it("returns false and adds an :unparseable error when YAML is NOT parseable", async () => {
      const localeFile = localeFileWithContent("<This isn't YAML>: foo: bar:");
      expect(await localeFile.isParseable()).toBe(false);
      expect(localeFile.errors.unparseable).toBeDefined();
    });
  });

  describe("#pluralizations", () => {
    it("returns the leaf where one of the keys is a pluralization key", async () => {
      const localeFile = localeFileWithContent(
        [
          "en:",
          "  cats:",
          "    one: one",
          "    two: two",
          "    three: three",
          "  dogs:",
          "    one: one",
          "    some: some",
          "  birds:",
          "    penguins: penguins",
          "    doves: doves",
        ].join("\n"),
      );
      expect(await localeFile.pluralizations()).toEqual({
        "en.cats": { one: "one", two: "two", three: "three" },
        "en.dogs": { one: "one", some: "some" },
      });
    });
  });

  describe("#invalid_pluralization_keys", () => {
    it("returns the parent that contains invalid pluralizations", async () => {
      const localeFile = localeFileWithContent(
        [
          "en:",
          "  cats: { one: one, two: two, tommy: tommy, tabby: tabby }",
          "  dogs: { one: one, some: some }",
          "  birds: { zero: zero, other: other }",
        ].join("\n"),
      );
      expect(await localeFile.invalidPluralizationKeys()).toEqual(["en.cats", "en.dogs"]);
      expect(localeFile.errors.invalidPluralizationKeys).toEqual(["en.cats", "en.dogs"]);
    });
  });

  describe("#missing_pluralization_keys", () => {
    it("returns the parents that containts missing pluralizations in with the english rules", async () => {
      const localeFile = localeFileWithContent(
        "en:\n  cats: { one: one }\n  dogs: { other: other }\n  birds: { one: one, other: other }",
      );
      expect(await localeFile.missingPluralizationKeys()).toEqual({
        "en.cats": ["other"],
        "en.dogs": ["one"],
      });
      expect(localeFile.errors.missingPluralizationKeys).toBeDefined();
    });

    it("returns the parents that containts missing pluralizations in with the russian rules", async () => {
      const localeFile = localeFileWithContent(
        [
          "ru:",
          "  cats: { one: one, few: few, many: many, other: other }",
          "  dogs: { one: one, other: some }",
          "  birds: { zero: zero, one: one, few: few, other: other }",
        ].join("\n"),
      );
      expect(await localeFile.missingPluralizationKeys()).toEqual({
        "ru.dogs": ["few", "many"],
        "ru.birds": ["many"],
      });
    });

    it("returns the parents that containts missing pluralizations in with the japanese rules", async () => {
      const localeFile = localeFileWithContent(
        "ja:\n  cats: { one: one }\n  dogs: { other: some }\n  birds: not really a pluralization",
      );
      expect(await localeFile.missingPluralizationKeys()).toEqual({ "ja.cats": ["other"] });
    });

    it("returns an empty hash when all pluralizations are complete", async () => {
      const localeFile = localeFileWithContent(
        "ja:\n  cats: { other: one }\n  dogs: { other: some }\n  birds: not really a pluralization",
      );
      expect(await localeFile.missingPluralizationKeys()).toEqual({});
      expect(localeFile.errors.missingPluralizationKeys).toBeUndefined();
    });
  });
});
