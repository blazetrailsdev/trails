import { beforeEach, describe, expect, it } from "vitest";
import { LocaleFile } from "../../lib/i18n-spec/index.js";
import { Tag } from "../../lib/iso/tag.js";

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
      const localeFile = localeFileWithContent("pt-BR:\n  hello: world");
      expect(await localeFile.locale()).toBeInstanceOf(Tag);
      expect((await localeFile.locale()).language!.code).toEqual("pt");
      expect((await localeFile.locale()).region!.code).toEqual("BR");
    });
  });

  describe("#is_parseable?", () => {
    let localeFile: LocaleFile;

    describe("when YAML is parseable", () => {
      beforeEach(() => {
        localeFile = localeFileWithContent("en:\n  hello: world");
      });

      it("returns true", async () => {
        expect(await localeFile.isParseable()).toEqual(true);
      });
    });

    describe("when YAML is NOT parseable", () => {
      beforeEach(() => {
        localeFile = localeFileWithContent("<This isn't YAML>: foo: bar:");
      });

      it("returns false", async () => {
        expect(await localeFile.isParseable()).toEqual(false);
      });

      it("adds an :unparseable error", async () => {
        await localeFile.isParseable();
        expect(localeFile.errors.unparseable).not.toBeNil();
      });
    });
  });

  describe("#pluralizations", () => {
    const content = `en:
        cats:
          one: one
          two: two
          three: three
        dogs:
          one: one
          some: some
        birds:
          penguins: penguins
          doves: doves`;

    it("returns the leaf where one of the keys is a pluralization key", async () => {
      const localeFile = localeFileWithContent(content);
      expect(await localeFile.pluralizations()).toEqual({
        "en.cats": { one: "one", two: "two", three: "three" },
        "en.dogs": { one: "one", some: "some" },
      });
    });
  });

  describe("#invalid_pluralization_keys", () => {
    const content = `en:
        cats:
          one: one
          two: two
          tommy: tommy
          tabby: tabby
        dogs:
          one: one
          some: some
        birds:
          zero: zero
          other: other`;
    let localeFile: LocaleFile;

    beforeEach(() => {
      localeFile = localeFileWithContent(content);
    });

    it("returns the parent that contains invalid pluralizations", async () => {
      expect((await localeFile.invalidPluralizationKeys()).length).toEqual(2);
      expect(await localeFile.invalidPluralizationKeys()).toContain("en.cats");
      expect(await localeFile.invalidPluralizationKeys()).toContain("en.dogs");
      expect(await localeFile.invalidPluralizationKeys()).not.toContain("en.birds");
    });

    it("adds a :invalid_pluralization_keys error with each invalid key", async () => {
      await localeFile.invalidPluralizationKeys();
      expect((await localeFile.invalidPluralizationKeys()).length).toEqual(2);
      expect(await localeFile.invalidPluralizationKeys()).toContain("en.cats");
      expect(await localeFile.invalidPluralizationKeys()).toContain("en.dogs");
      expect(await localeFile.invalidPluralizationKeys()).not.toContain("en.birds");
    });
  });

  describe("#missing_pluralization_keys", () => {
    it("returns the parents that containts missing pluralizations in with the english rules", async () => {
      const content = `en:
        cats:
          one: one
        dogs:
          other: other
        birds:
          one: one
          other: other`;
      const localeFile = localeFileWithContent(content);
      expect(await localeFile.missingPluralizationKeys()).toEqual({
        "en.cats": ["other"],
        "en.dogs": ["one"],
      });
      expect(localeFile.errors.missingPluralizationKeys).not.toBeNil();
    });

    it("returns the parents that containts missing pluralizations in with the russian rules", async () => {
      const content = `ru:
        cats:
          one: one
          few: few
          many: many
          other: other
        dogs:
          one: one
          other: some
        birds:
          zero: zero
          one: one
          few: few
          other: other`;
      const localeFile = localeFileWithContent(content);
      expect(await localeFile.missingPluralizationKeys()).toEqual({
        "ru.dogs": ["few", "many"],
        "ru.birds": ["many"],
      });
      expect(localeFile.errors.missingPluralizationKeys).not.toBeNil();
    });

    it("returns the parents that containts missing pluralizations in with the japanese rules", async () => {
      const content = `ja:
        cats:
          one: one
        dogs:
          other: some
        birds: not really a pluralization`;
      const localeFile = localeFileWithContent(content);
      expect(await localeFile.missingPluralizationKeys()).toEqual({ "ja.cats": ["other"] });
      expect(localeFile.errors.missingPluralizationKeys).not.toBeNil();
    });

    it("returns an empty hash when all pluralizations are complete", async () => {
      const content = `ja:
        cats:
          other: one
        dogs:
          other: some
        birds: not really a pluralization`;
      const localeFile = localeFileWithContent(content);
      expect(await localeFile.missingPluralizationKeys()).toEqual({});
      expect(localeFile.errors.missingPluralizationKeys).toBeNil();
    });
  });
});
