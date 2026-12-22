import { beforeEach, describe, expect, it } from "vitest";
import { FakeApp } from "./support/fake-app.js";

describe("Locale loading", () => {
  const app = FakeApp;

  const translateStuff = async () => {
    const { I18n } = await import("@blazetrails/activesupport");
    return (
      `In Arabic: ${I18n.t("devise.failure.locked", { locale: "ar" })}\n` +
      `In Azerbajani: ${I18n.t("devise.failure.locked", { locale: "az" })}\n` +
      `In Bulgarian: ${I18n.t("devise.failure.locked", { locale: "bg" })}\n`
    );
  };

  describe("when i18n.available_locales are specified in config", () => {
    let translations: string;

    beforeEach(async () => {
      translations = await app.run(translateStuff, (config) => {
        config.i18n.availableLocales = ["ar", "az"];
      });
    });

    it("loads only specified locales", () => {
      const expectedTranslations =
        "In Arabic: تم غلق حسابك.\n" +
        "In Azerbajani: Sizin hesabınız bloklanmışdır.\n" +
        "In Bulgarian: Translation missing: bg.devise.failure.locked\n";

      expect(translations).toEqual(expectedTranslations);
    });
  });

  describe("when single locale is assigned to i18n.available_locales", () => {
    let translations: string;

    beforeEach(async () => {
      translations = await app.run(translateStuff, (config) => {
        config.i18n.availableLocales = "ar";
      });
    });

    it("loads only this locale", () => {
      const expectedTranslations =
        "In Arabic: تم غلق حسابك.\n" +
        "In Azerbajani: Translation missing: az.devise.failure.locked\n" +
        "In Bulgarian: Translation missing: bg.devise.failure.locked\n";

      expect(translations).toEqual(expectedTranslations);
    });
  });

  describe("when i18n.available_locales is not set", () => {
    let translations: string;

    beforeEach(async () => {
      translations = await app.run(translateStuff);
    });

    it("loads all locales", () => {
      const expectedTranslations =
        "In Arabic: تم غلق حسابك.\n" +
        "In Azerbajani: Sizin hesabınız bloklanmışdır.\n" +
        "In Bulgarian: Профилът Ви е заключен.\n";

      expect(translations).toEqual(expectedTranslations);
    });
  });
});
