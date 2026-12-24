import { expect, it } from "vitest";
import type { Language } from "../../support/transliteration-rule-for.js";

export function ukrainianTransliteration({ t }: Language): void {
  it("properly transliterates 'ь'", async () => {
    expect(await t("Ь")).toBe("");
    expect(await t("ь")).toBe("");
  });

  it("properly transliterates 'Аa'", async () => {
    expect(await t("А")).toBe("A");
    expect(await t("а")).toBe("a");
  });

  it("properly transliterates 'Бб'", async () => {
    expect(await t("Б")).toBe("B");
    expect(await t("б")).toBe("b");
  });

  it("properly transliterates 'Вв'", async () => {
    expect(await t("В")).toBe("V");
    expect(await t("в")).toBe("v");
  });

  it("properly transliterates 'Гг'", async () => {
    expect(await t("Г")).toBe("H");
    expect(await t("г")).toBe("h");
  });

  it("properly transliterates 'Ґґ'", async () => {
    expect(await t("Ґ")).toBe("G");
    expect(await t("ґ")).toBe("g");
  });

  it("properly transliterates 'Дд'", async () => {
    expect(await t("Д")).toBe("D");
    expect(await t("д")).toBe("d");
  });

  it("properly transliterates 'Ее'", async () => {
    expect(await t("Е")).toBe("E");
    expect(await t("е")).toBe("e");
  });

  it("properly transliterates 'Жж'", async () => {
    expect(await t("Ж")).toBe("ZH");
    expect(await t("ж")).toBe("zh");
  });

  it("properly transliterates 'Зз'", async () => {
    expect(await t("З")).toBe("Z");
    expect(await t("з")).toBe("z");
  });

  it("properly transliterates 'Ии'", async () => {
    expect(await t("И")).toBe("Y");
    expect(await t("и")).toBe("y");
  });

  it("properly transliterates 'Іі'", async () => {
    expect(await t("І")).toBe("I");
    expect(await t("і")).toBe("i");
  });

  it("properly transliterates 'Кк'", async () => {
    expect(await t("К")).toBe("K");
    expect(await t("к")).toBe("k");
  });

  it("properly transliterates 'Лл'", async () => {
    expect(await t("Л")).toBe("L");
    expect(await t("л")).toBe("l");
  });

  it("properly transliterates 'Мм'", async () => {
    expect(await t("М")).toBe("M");
    expect(await t("м")).toBe("m");
  });

  it("properly transliterates 'Нн'", async () => {
    expect(await t("Н")).toBe("N");
    expect(await t("н")).toBe("n");
  });

  it("properly transliterates 'Оо'", async () => {
    expect(await t("О")).toBe("O");
    expect(await t("о")).toBe("o");
  });

  it("properly transliterates 'Пп'", async () => {
    expect(await t("П")).toBe("P");
    expect(await t("п")).toBe("p");
  });

  it("properly transliterates 'Рр'", async () => {
    expect(await t("Р")).toBe("R");
    expect(await t("р")).toBe("r");
  });

  it("properly transliterates 'Сс'", async () => {
    expect(await t("С")).toBe("S");
    expect(await t("с")).toBe("s");
  });

  it("properly transliterates 'Тт'", async () => {
    expect(await t("Т")).toBe("T");
    expect(await t("т")).toBe("t");
  });

  it("properly transliterates 'Уу'", async () => {
    expect(await t("У")).toBe("U");
    expect(await t("у")).toBe("u");
  });

  it("properly transliterates 'Фф'", async () => {
    expect(await t("Ф")).toBe("F");
    expect(await t("ф")).toBe("f");
  });

  it("properly transliterates 'Хх'", async () => {
    expect(await t("Х")).toBe("KH");
    expect(await t("х")).toBe("kh");
  });

  it("properly transliterates 'Цц'", async () => {
    expect(await t("Ц")).toBe("TS");
    expect(await t("ц")).toBe("ts");
  });

  it("properly transliterates 'Чч'", async () => {
    expect(await t("Ч")).toBe("CH");
    expect(await t("ч")).toBe("ch");
  });

  it("properly transliterates 'Шш'", async () => {
    expect(await t("Ш")).toBe("SH");
    expect(await t("ш")).toBe("sh");
  });

  it("properly transliterates 'Щщ'", async () => {
    expect(await t("Щ")).toBe("SHCH");
    expect(await t("щ")).toBe("shch");
  });

  it("properly transliterates 'зг'", async () => {
    expect(await t("зг")).toBe("zgh");
    expect(await t("Згори")).toBe("Zghory");
    expect(await t("РОЗГОН")).toBe("ROZGHON");
  });

  it("properly transliterates apostrophe", async () => {
    expect(await t("д'Арк")).toBe("dArk");
    expect(await t("д’Арк")).toBe("dArk");
    expect(await t("ці 'треба' залишити")).toBe("tsi 'treba' zalyshyty");
  });

  it("properly transliterates 'Єє'", async () => {
    expect(await t("Єнакієве")).toBe("Yenakiieve");
    expect(await t("євродолар")).toBe("yevrodolar");
    expect(await t("Гаєвич")).toBe("Haievych");
    expect(await t("Короп'є")).toBe("Koropie");
  });

  it("properly transliterates 'Її'", async () => {
    expect(await t("Їжакевич")).toBe("Yizhakevych");
    expect(await t("їсти")).toBe("yisty");
    expect(await t("Кадиївка")).toBe("Kadyivka");
    expect(await t("Мар'їне")).toBe("Marine");
  });

  it("properly transliterates 'Йй'", async () => {
    expect(await t("Йосипівка")).toBe("Yosypivka");
    expect(await t("йоржик")).toBe("yorzhyk");
    expect(await t("Стрий")).toBe("Stryi");
    expect(await t("Андрій")).toBe("Andrii");
  });

  it("properly transliterates 'Юю'", async () => {
    expect(await t("Юрій")).toBe("Yurii");
    expect(await t("юрба")).toBe("yurba");
    expect(await t("Корюківка")).toBe("Koriukivka");
  });

  it("properly transliterates 'Яя'", async () => {
    expect(await t("Яготин")).toBe("Yahotyn");
    expect(await t("ялина")).toBe("yalyna");
    expect(await t("Костянтин")).toBe("Kostiantyn");
    expect(await t("Знам'янка")).toBe("Znamianka");
    expect(await t("Феодосія")).toBe("Feodosiia");
  });

  it("properly transliterates mixed case chars in a string", async () => {
    expect(await t("ЖОЗЕФ МОНЬЄ")).toBe("ZHOZEF MONIE");
    expect(await t("СПАЛАХ, поЇхали, МаріЯ")).toBe("SPALAKH, poIkhaly, MariIA");
    expect(await t("ЖаН жеНе")).toBe("ZhaN zheNe");
  });

  it("properly transliterates strings with punctuation, digits and symbols", async () => {
    expect(await t("© Іван Кошелівець. Жанна д'Арк. Київ 1997, ISBN 5-7372-0031-0")).toBe(
      "© Ivan Koshelivets. Zhanna dArk. Kyiv 1997, ISBN 5-7372-0031-0",
    );
  });
}
