import { beforeEach, describe, expect, it } from "vitest";
import { ActiveSupport, I18n } from "@blazetrails/activesupport";
import { TrailsI18n } from "@blazetrails/trails-i18n";
import { Trailtie } from "@blazetrails/trails-i18n/trailtie";

describe("Ordinals for", () => {
  const config = {
    eagerLoadNamespaces: [],
    get i18n() {
      return { availableLocales: I18n.availableLocales() };
    },
    trailsI18n: TrailsI18n,
  };
  const app = { config };
  const staticSuffixLocales: [string[], string][] = [
    [
      "be bs cs da de de-AT de-CH de-DE eo et fa fi hr hu is ka lb lt lv mk nb ne nn pl sk sl sq sr sw tr".split(
        " ",
      ),
      ".",
    ],
    [["nl", "nl-NL", "nl-BE"], "e"],
  ];
  const { ordinalize } = ActiveSupport.Inflector;

  beforeEach(async () => {
    I18n.setAvailableLocales([
      ...staticSuffixLocales.flatMap(([locales]) => locales),
      ..."fr en fr-CA fr-CH fr-FR gd".split(" "),
    ]);

    for (const init of Trailtie.initializers) await init.bind(app).run(app);
    await I18n.backend().reloadBang();
  });

  describe("French", () => {
    it("uses the custom rules", () => {
      for (const locale of ["fr", "fr-CA", "fr-CH", "fr-FR"]) {
        I18n.withLocale(locale, () => {
          expect(ordinalize(1)).toBe("1er");
          expect(ordinalize(2)).toBe("2e");
          expect(ordinalize(3)).toBe("3e");
        });
      }
    });
  });

  describe("English", () => {
    it("uses the default rules", () => {
      I18n.withLocale("en", () => {
        expect(ordinalize(1)).toBe("1st");
        expect(ordinalize(2)).toBe("2nd");
        expect(ordinalize(3)).toBe("3rd");
      });
    });
  });

  describe("ScottishGaelic", () => {
    it("uses the custom rules", () => {
      I18n.withLocale("gd", () => {
        expect(ordinalize(1)).toBe("1ᵈ");
        expect(ordinalize(2)).toBe("2ⁿᵃ");
        expect(ordinalize(3)).toBe("3ˢ");
        expect(ordinalize(4)).toBe("4ᵐʰ");
      });
    });
  });

  describe("locales with a static suffix", () => {
    it("uses the custom rule", () => {
      for (const [locales, suffix] of staticSuffixLocales) {
        for (const locale of locales) {
          I18n.withLocale(locale, () => {
            expect(ordinalize(0)).toBe(`0${suffix}`);
            expect(ordinalize(1)).toBe(`1${suffix}`);
            expect(ordinalize(2)).toBe(`2${suffix}`);
          });
        }
      }
    });
  });
});
