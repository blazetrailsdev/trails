import path from "node:path";
import { describe, expect, it } from "vitest";
import { Trailtie } from "@blazetrails/trails-i18n/trailtie";
import { boot } from "./support/boot.js";

async function i18n() {
  return (await import("@blazetrails/activesupport")).I18n;
}

async function loaded(): Promise<string[]> {
  const files = (await i18n()).loadPath().map(String);
  return files
    .map((file) => path.normalize(file).split("/packages/trails-i18n/lib/rails/")[1])
    .filter((file) => file !== undefined)
    .sort();
}

const MINUTES = "datetime.distance_in_words.x_minutes";

describe("Trailtie", () => {
  it("names a Symbol locale's files as it does a String's", () => {
    expect(Trailtie.patternFrom([":en", ":fr"])).toBe("{en,fr}");
    expect(Trailtie.patternFrom(["en", "fr"])).toBe("{en,fr}");
    expect(Trailtie.patternFrom(":en")).toBe("{en}");
    expect(Trailtie.patternFrom(null)).toBe("*");
  });

  it("loads only the locales the application names", async () => {
    await boot((config) => {
      config.i18n.availableLocales = ["en", "fr", "ru"];
    });

    expect(await loaded()).toEqual([
      "locale/en.ts",
      "locale/fr.ts",
      "locale/ru.ts",
      "ordinals/fr.ts",
      "pluralization/en.ts",
      "pluralization/fr.ts",
      "pluralization/ru.ts",
      "transliteration/fr.ts",
      "transliteration/ru.ts",
    ]);

    const I18n = await i18n();
    const { distanceOfTimeInWords } = await import("@blazetrails/actionview/helpers/date-helper");
    const { NumberHelper } = await import("@blazetrails/activesupport");
    I18n.withLocale("ru", () => {
      expect(
        [60, 120, 300, 660, 1260].map((seconds) =>
          distanceOfTimeInWords(new Date(0), new Date(seconds * 1000)),
        ),
      ).toEqual(["1 минута", "2 минуты", "5 минут", "11 минут", "21 минута"]);
      expect(NumberHelper.numberToHumanSize(12345678)).toBe("11,8 МБ");
    });
    I18n.withLocale("fr", () => {
      expect(NumberHelper.numberToCurrency(-1234.5)).toBe("-1 234,50 €");
    });
  });

  it("translates a long date and a failed length validation", async () => {
    await boot((config) => {
      config.i18n.availableLocales = ["en", "fr", "ru"];
    });
    const I18n = await i18n();
    const { Date: RubyDate } = await import("@blazetrails/date");
    const { Model } = await import("@blazetrails/activemodel");

    class Person extends Model {
      name: string | null = null;

      static {
        this.validatesLengthOf("name", { minimum: 2 });
      }
    }

    expect(I18n.l(RubyDate.parse("2026-05-09"), { format: ":long", locale: "ru" })).toBe(
      "9 мая 2026",
    );
    await I18n.withLocale("fr", async () => {
      const person = new Person();
      person.name = "a";
      expect(await person.isValid()).toBe(false);
      expect(person.errors.fullMessages).toEqual(["Name est trop court (au moins 2 caractères)"]);
    });
  });

  it("answers I18n.t in an application initializer", async () => {
    await boot((config) => {
      config.i18n.availableLocales = ["en", "ru"];
    });
    const { Trails } = await import("@blazetrails/trailties");
    expect((Trails as { greeting?: unknown }).greeting).toBe("5 минут");
  });

  it("loads every locale where the application names none", async () => {
    await boot();
    const files = await loaded();
    expect(files.filter((file) => file.startsWith("locale/"))).toHaveLength(123);
    expect(files).toHaveLength(123 + 38 + 112 + 18);
    expect((await i18n()).t("errors.template.body", { locale: "tt" })).toBe(":");
  });

  it("accepts a single locale", async () => {
    await boot((config) => {
      config.i18n.availableLocales = "ru";
      config.i18n.defaultLocale = "ru";
    });
    expect(await loaded()).toEqual([
      "locale/ru.ts",
      "pluralization/ru.ts",
      "transliteration/ru.ts",
    ]);
  });

  it("loads only the enabled modules", async () => {
    await boot((config) => {
      config.i18n.availableLocales = ["en", "ru"];
      config.trailsI18n.enabledModules = ["pluralization"];
    });
    expect(await loaded()).toEqual(["pluralization/en.ts", "pluralization/ru.ts"]);
  });

  it("lets the application and an engine override a translation", async () => {
    await boot((config) => {
      config.i18n.availableLocales = ["en", "fr"];
    });
    const I18n = await i18n();
    expect(I18n.t("date.formats.long", { locale: "fr" })).toBe("le %d/%m/%Y");
    expect(I18n.t("time.am", { locale: "fr" })).toBe("matin");
    expect(I18n.t("time.pm", { locale: "fr" })).toBe("pm");
  });

  it("pluralizes through a Chain of Simple backends", async () => {
    await boot(async (config) => {
      const { Chain, Simple } = await i18n();
      config.i18n.availableLocales = ["en", "ru"];
      config.i18n.backend = new Chain(new Simple());
    });
    expect((await i18n()).t(MINUTES, { locale: "ru", count: 21 })).toBe("21 минута");
  });

  it("pluralizes with fallbacks", async () => {
    await boot((config) => {
      config.i18n.availableLocales = ["en", "ru"];
      config.i18n.fallbacks = true;
    });
    const I18n = await i18n();
    expect(I18n.t(MINUTES, { locale: "ru", count: 2 })).toBe("2 минуты");
  });

  it("transliterates in the application's locale", async () => {
    await boot((config) => {
      config.i18n.availableLocales = ["en", "ru"];
    });
    const { ActiveSupport } = await import("@blazetrails/activesupport");
    expect(ActiveSupport.Inflector.parameterize("Привет мир", { locale: "ru" })).toBe("privet-mir");
  });
});

describe("TrailsI18n", () => {
  it("keeps the enabled modules in a Set", async () => {
    const { TrailsI18n } = await import("../lib/trails-i18n.js");
    TrailsI18n.enabledModules = [];
    expect(TrailsI18n.enabledModules).toEqual(new Set());
    TrailsI18n.enabledModules = ["locale", "locale"];
    expect(TrailsI18n.enabledModules).toEqual(new Set(["locale"]));
  });
});
