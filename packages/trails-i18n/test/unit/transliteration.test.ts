import { describe, expect, it } from "vitest";
import { transliterationRuleFor } from "../support/transliteration-rule-for.js";
import { anOrdinaryTransliterationRule } from "./transliteration/ordinary.js";
import { ukrainianTransliteration } from "./transliteration/ukrainian.js";

describe("Transliteration rule for", () => {
  describe("Bulgarian", () => {
    const language = transliterationRuleFor("bg");
    const { t } = language;
    anOrdinaryTransliterationRule(language);

    it("works", async () => {
      expect(await t("съществуват")).toBe("sashtestvuvat");
    });
  });

  describe("Russian", () => {
    const language = transliterationRuleFor("ru");
    const { t } = language;
    anOrdinaryTransliterationRule(language);

    it("should transliterate properly", async () => {
      expect(await t("Это просто некий текст")).toBe("Eto prosto nekiy tekst");
      expect(await t("щ")).toBe("sch");
      expect(await t("стансы")).toBe("stansy");
      expect(await t("упущение")).toBe("upuschenie");
      expect(await t("ш")).toBe("sh");
      expect(await t("Ш")).toBe("SH");
      expect(await t("ц")).toBe("ts");
    });

    it("should properly transliterate mixed russian-english strings", async () => {
      expect(
        await t(
          "Это кусок строки русских букв v peremeshku s latinizey i амперсандом (pozor!) & something",
        ),
      ).toBe(
        "Eto kusok stroki russkih bukv v peremeshku s latinizey i ampersandom (pozor!) & something",
      );
    });

    it("should properly transliterate mixed case chars in a string", async () => {
      expect(await t("НЕВЕРОЯТНОЕ УПУЩЕНИЕ")).toBe("NEVEROYATNOE UPUSCHENIE");
      expect(await t("Невероятное Упущение")).toBe("Neveroyatnoe Upuschenie");
      expect(await t("Шерстяной Заяц")).toBe("Sherstyanoy Zayats");
      expect(await t("Н.П. Шерстяков")).toBe("N.P. Sherstyakov");
      expect(await t("ШАРОВАРЫ")).toBe("SHAROVARY");
    });

    it("should work for multi-char substrings", async () => {
      expect(await t("38 воробьёв")).toBe("38 vorobiev");
      expect(await t("Вася Воробьёв")).toBe("Vasya Vorobiev");
      expect(await t("Алябьев")).toBe("Alyabiev");
      expect(await t("АЛЯБЬЕВ")).toBe("ALYABIEV");
    });
  });

  describe("Ukrainian", () => {
    const language = transliterationRuleFor("uk");
    anOrdinaryTransliterationRule(language);

    ukrainianTransliteration(language);
  });
});
