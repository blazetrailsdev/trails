import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { toF } from "@blazetrails/ruby-compat/numeric";
import { pluralizationRuleFor } from "../support/pluralization-rule-for.js";
import { eastSlavic } from "./pluralization/east-slavic.js";
import { oneFewOtherFormsLanguage } from "./pluralization/one-few-other.js";
import { oneOtherFormsLanguage } from "./pluralization/one-other.js";
import { oneUpto2OtherFormsLanguage } from "./pluralization/one-upto-two-other.js";
import { oneWithZeroOtherFormsLanguage } from "./pluralization/one-with-zero-other.js";
import { anOrdinaryPluralizationRule } from "./pluralization/ordinary.js";
import { otherFormLanguage } from "./pluralization/other.js";
import { romanianLanguage } from "./pluralization/romanian.js";
import { westSlavic } from "./pluralization/west-slavic.js";

describe("Pluralization rule for", () => {
  describe("Arabic", () => {
    const language = pluralizationRuleFor("ar");
    const { rule, pluralKeys } = language;
    anOrdinaryPluralizationRule(language);
    it('has "zero", "one", "two", "few", "many" and "other" plural keys', async () => {
      expect((await pluralKeys()).length).toBe(6);
      expect(await pluralKeys()).toInclude(
        Symbol.for("zero"),
        Symbol.for("one"),
        Symbol.for("two"),
        Symbol.for("few"),
        Symbol.for("many"),
        Symbol.for("other"),
      );
    });

    it("detects that 0 in category 'zero'", async () => {
      expect((await rule())(0)).toBe(":zero");
    });

    it("detects that 1 in category 'one'", async () => {
      expect((await rule())(1)).toBe(":one");
    });

    it("detects that 2 in category 'two'", async () => {
      expect((await rule())(2)).toBe(":two");
    });

    for (const count of [3, 4, 5, 6, 7, 8, 9, 10, 103, 105, 110]) {
      it(`detects that ${rbInspect(count)} in category 'few'`, async () => {
        expect((await rule())(count)).toBe(":few");
      });
    }

    for (const count of [11, 12, 20, 51, 67, 89, 91, 99, 111, 158, 199]) {
      it(`detects that ${rbInspect(count)} in category 'many'`, async () => {
        expect((await rule())(count)).toBe(":many");
      });
    }

    for (const count of [0.3, 1.2, 2.2, 8.5, 11.68, 100, 101, 102, 200, 201, 202, null, "abc"]) {
      it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
        expect((await rule())(count)).toBe(":other");
      });
    }
  });

  describe("Azerbaijani", () => {
    const language = pluralizationRuleFor("az");
    anOrdinaryPluralizationRule(language);
    otherFormLanguage(language);
  });

  describe("Belarusian", () => {
    const language = pluralizationRuleFor("be");
    anOrdinaryPluralizationRule(language);
    eastSlavic(language);
  });

  describe("Bosnian", () => {
    const language = pluralizationRuleFor("bs");
    anOrdinaryPluralizationRule(language);
    oneFewOtherFormsLanguage(language);
  });

  describe("Croatian", () => {
    const language = pluralizationRuleFor("hr");
    anOrdinaryPluralizationRule(language);
    oneFewOtherFormsLanguage(language);
  });

  describe("Czech", () => {
    const language = pluralizationRuleFor("cs");
    anOrdinaryPluralizationRule(language);
    westSlavic(language);
  });

  describe("French", () => {
    const language = pluralizationRuleFor("fr");
    anOrdinaryPluralizationRule(language);
    oneUpto2OtherFormsLanguage(language);
  });

  describe("Georgian", () => {
    const language = pluralizationRuleFor("ka");
    anOrdinaryPluralizationRule(language);
    oneOtherFormsLanguage(language);
  });

  describe("Hebrew", () => {
    const language = pluralizationRuleFor("he");
    anOrdinaryPluralizationRule(language);
  });

  describe("Hindi", () => {
    const language = pluralizationRuleFor("hi");
    anOrdinaryPluralizationRule(language);
    oneWithZeroOtherFormsLanguage(language);
  });

  describe("Hungarian", () => {
    const language = pluralizationRuleFor("hu");
    anOrdinaryPluralizationRule(language);
    oneOtherFormsLanguage(language);
  });

  describe("Icelandic", () => {
    const language = pluralizationRuleFor("is");
    const { rule, pluralKeys } = language;
    anOrdinaryPluralizationRule(language);
    it('has "one" and "other" plural keys', async () => {
      expect((await pluralKeys()).length).toBe(2);
      expect(await pluralKeys()).toInclude(Symbol.for("one"), Symbol.for("other"));
    });

    for (const count of [1, 21, 31, 41, 51, 61, 101, 121, 1001, toF(21)]) {
      it(`detects that ${rbInspect(count)} in category 'one'`, async () => {
        expect((await rule())(count)).toBe(":one");
      });
    }

    for (const count of [
      0,
      0.4,
      1.7,
      2,
      5,
      10,
      11,
      20,
      22,
      37,
      40,
      111,
      211,
      1011,
      123,
      null,
      "abc",
    ]) {
      it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
        expect((await rule())(count)).toBe(":other");
      });
    }
  });

  describe("Odiya", () => {
    const language = pluralizationRuleFor("or");
    anOrdinaryPluralizationRule(language);
    oneWithZeroOtherFormsLanguage(language);
  });

  describe("Indonesian", () => {
    const language = pluralizationRuleFor("id");
    anOrdinaryPluralizationRule(language);
    otherFormLanguage(language);
  });

  describe("Japanese", () => {
    const language = pluralizationRuleFor("ja");
    anOrdinaryPluralizationRule(language);
    otherFormLanguage(language);
  });

  describe("Kannada", () => {
    const language = pluralizationRuleFor("kn");
    anOrdinaryPluralizationRule(language);
    otherFormLanguage(language);
  });

  describe("Kazakh", () => {
    const language = pluralizationRuleFor("kk");
    anOrdinaryPluralizationRule(language);
    oneOtherFormsLanguage(language);
  });

  describe("Khmer", () => {
    const language = pluralizationRuleFor("km");
    anOrdinaryPluralizationRule(language);
    otherFormLanguage(language);
  });

  describe("Korean", () => {
    const language = pluralizationRuleFor("ko");
    anOrdinaryPluralizationRule(language);
    otherFormLanguage(language);
  });

  describe("Lao", () => {
    const language = pluralizationRuleFor("lo");
    anOrdinaryPluralizationRule(language);
    otherFormLanguage(language);
  });

  describe("Latvian", () => {
    const language = pluralizationRuleFor("lv");
    const { rule, pluralKeys } = language;
    anOrdinaryPluralizationRule(language);
    it('has "one" and "other" plural keys', async () => {
      expect((await pluralKeys()).length).toBe(2);
      expect(await pluralKeys()).toInclude(Symbol.for("one"), Symbol.for("other"));
    });

    for (const count of [1, 21, 31, 41, 51, 61, 101]) {
      it(`detects that ${rbInspect(count)} in category 'one'`, async () => {
        expect((await rule())(count)).toBe(":one");
      });
    }

    for (const count of [0, 0.4, 1.7, 2, 5, 10, 11, 20, 22, 37, 40, 111, 123, null, "abc"]) {
      it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
        expect((await rule())(count)).toBe(":other");
      });
    }
  });

  describe("Lithuanian", () => {
    const language = pluralizationRuleFor("lt");
    const { rule, pluralKeys } = language;
    anOrdinaryPluralizationRule(language);
    it('has "one", "few" and "other" plural keys', async () => {
      expect((await pluralKeys()).length).toBe(3);
      expect(await pluralKeys()).toInclude(
        Symbol.for("one"),
        Symbol.for("few"),
        Symbol.for("other"),
      );
    });

    for (const count of [1, 21, 31, 41, 51, 61, 101]) {
      it(`detects that ${rbInspect(count)} in category 'one'`, async () => {
        expect((await rule())(count)).toBe(":one");
      });
    }

    for (const count of [2, 3, 5, 8, 9, 22, 26, 29, 32, 34, 39, 109]) {
      it(`detects that ${rbInspect(count)} in category 'few'`, async () => {
        expect((await rule())(count)).toBe(":few");
      });
    }

    for (const count of [0, 0.4, 1.7, 10, 11, 15, 20, 30, 40, 70, 111, 122.7, null, "abc"]) {
      it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
        expect((await rule())(count)).toBe(":other");
      });
    }
  });

  describe("Macedonian", () => {
    const language = pluralizationRuleFor("mk");
    const { rule, pluralKeys } = language;
    anOrdinaryPluralizationRule(language);
    it('has "one" and "other" plural keys', async () => {
      expect((await pluralKeys()).length).toBe(2);
      expect(await pluralKeys()).toInclude(Symbol.for("one"), Symbol.for("other"));
    });

    for (const count of [1, 21, 31, 41, 51, 61, 101, 121, 131, 1001, toF(21)]) {
      it(`detects that ${rbInspect(count)} in category 'one'`, async () => {
        expect((await rule())(count)).toBe(":one");
      });
    }

    for (const count of [
      0,
      0.4,
      1.7,
      2,
      7,
      10,
      11,
      15,
      20,
      27,
      33,
      46,
      70,
      111,
      211,
      1011,
      122.7,
      null,
      "abc",
    ]) {
      it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
        expect((await rule())(count)).toBe(":other");
      });
    }
  });

  describe("Malagasy", () => {
    const language = pluralizationRuleFor("mg");
    anOrdinaryPluralizationRule(language);
    oneWithZeroOtherFormsLanguage(language);
  });

  describe("Malay", () => {
    const language = pluralizationRuleFor("ms");
    anOrdinaryPluralizationRule(language);
    otherFormLanguage(language);
  });

  describe("Persian", () => {
    const language = pluralizationRuleFor("fa");
    anOrdinaryPluralizationRule(language);
    otherFormLanguage(language);
  });

  describe("Polish", () => {
    const language = pluralizationRuleFor("pl");
    const { rule, pluralKeys } = language;
    anOrdinaryPluralizationRule(language);
    it('has "one", "few", "many" and "other" plural keys', async () => {
      expect((await pluralKeys()).length).toBe(4);
      expect(await pluralKeys()).toInclude(
        Symbol.for("one"),
        Symbol.for("few"),
        Symbol.for("many"),
        Symbol.for("other"),
      );
    });

    it("detects that 1 in category 'one'", async () => {
      expect((await rule())(1)).toBe(":one");
    });

    for (const count of [2, 3, 4, 22, 23, 24, 92, 93, 94]) {
      it(`detects that ${rbInspect(count)} in category 'few'`, async () => {
        expect((await rule())(count)).toBe(":few");
      });
    }

    for (const count of [0, 5, 8, 10, 11, 18, 20, 21, 25, 27, 30, 31, 35, 38, 40, 41, 114]) {
      it(`detects that ${rbInspect(count)} in category 'many'`, async () => {
        expect((await rule())(count)).toBe(":many");
      });
    }

    for (const count of [1.2, 3.7, 11.5, 20.8, 1_004.3, null, "abc"]) {
      it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
        expect((await rule())(count)).toBe(":other");
      });
    }
  });

  describe("Romanian", () => {
    const language = pluralizationRuleFor("ro");
    anOrdinaryPluralizationRule(language);
    romanianLanguage(language);
  });

  describe("Russian", () => {
    const language = pluralizationRuleFor("ru");
    anOrdinaryPluralizationRule(language);
    eastSlavic(language);
  });

  describe("ScottishGaelic", () => {
    const language = pluralizationRuleFor("gd");
    const { rule, pluralKeys } = language;
    anOrdinaryPluralizationRule(language);
    it('has "one", "two", "few" and "other" plural keys', async () => {
      expect((await pluralKeys()).length).toBe(4);
      expect(await pluralKeys()).toInclude(
        Symbol.for("one"),
        Symbol.for("two"),
        Symbol.for("few"),
        Symbol.for("other"),
      );
    });

    for (const count of [1, 11, 1.2, 11.99]) {
      it(`detects that ${rbInspect(count)} in category 'one'`, async () => {
        expect((await rule())(count)).toBe(":one");
      });
    }

    for (const count of [2, 12, 2.2, 12.99]) {
      it(`detects that ${rbInspect(count)} in category 'two'`, async () => {
        expect((await rule())(count)).toBe(":two");
      });
    }

    for (const count of [
      3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 9, 10, 13, 14, 15, 16, 17, 18, 19, 19.5,
    ]) {
      it(`detects that ${rbInspect(count)} in category 'few'`, async () => {
        expect((await rule())(count)).toBe(":few");
      });
    }

    for (const count of [0, 20, 21, 23, 100, 20.8, 1_004.3, null, "abc"]) {
      it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
        expect((await rule())(count)).toBe(":other");
      });
    }
  });

  describe("Sardinian", () => {
    const language = pluralizationRuleFor("sc");
    anOrdinaryPluralizationRule(language);
    oneOtherFormsLanguage(language);
  });

  describe("Serbian", () => {
    const language = pluralizationRuleFor("sr");
    const { rule, pluralKeys } = language;
    anOrdinaryPluralizationRule(language);
    oneFewOtherFormsLanguage(language);
    it('has "one", "few", and "other" plural keys', async () => {
      expect((await pluralKeys()).length).toBe(3);
      expect(await pluralKeys()).toInclude(
        Symbol.for("one"),
        Symbol.for("few"),
        Symbol.for("other"),
      );
    });

    for (const count of [1, 21, 31, 41, 51, 61, 81, 101, 1_031]) {
      it(`detects that ${rbInspect(count)} in category 'one'`, async () => {
        expect((await rule())(count)).toBe(":one");
      });
    }

    for (const count of [2, 3, 4, 22, 23, 24, 102, 1_034]) {
      it(`detects that ${rbInspect(count)} in category 'few'`, async () => {
        expect((await rule())(count)).toBe(":few");
      });
    }

    for (const count of [0.11, 0.13, 56.78, 11, 12, 13, 14, 15, 27, 100, 1_012, null, "abc"]) {
      it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
        expect((await rule())(count)).toBe(":other");
      });
    }
  });

  describe("Slovak", () => {
    const language = pluralizationRuleFor("sk");
    anOrdinaryPluralizationRule(language);
    westSlavic(language);
  });

  describe("Slovenian", () => {
    const language = pluralizationRuleFor("sl");
    const { rule, pluralKeys } = language;
    anOrdinaryPluralizationRule(language);
    it('has "one", "two", "few", and "other" plural keys', async () => {
      expect((await pluralKeys()).length).toBe(4);
      expect(await pluralKeys()).toInclude(
        Symbol.for("one"),
        Symbol.for("few"),
        Symbol.for("two"),
        Symbol.for("other"),
      );
    });

    for (const count of [1, 101, 201, 301, 601]) {
      it(`detects that ${rbInspect(count)} in category 'one'`, async () => {
        expect((await rule())(count)).toBe(":one");
      });
    }

    for (const count of [2, 102, 302, 502]) {
      it(`detects that ${rbInspect(count)} in category 'two'`, async () => {
        expect((await rule())(count)).toBe(":two");
      });
    }

    for (const count of [3, 4, 103, 104, 203, 204, 403, 404]) {
      it(`detects that ${rbInspect(count)} in category 'few'`, async () => {
        expect((await rule())(count)).toBe(":few");
      });
    }

    for (const count of [
      0,
      1.2,
      3.7,
      5,
      10,
      11,
      12,
      13,
      17,
      20,
      21,
      23,
      71,
      84,
      99,
      100,
      null,
      "abc",
    ]) {
      it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
        expect((await rule())(count)).toBe(":other");
      });
    }
  });

  describe("Tagalog", () => {
    const language = pluralizationRuleFor("tl");
    anOrdinaryPluralizationRule(language);
    oneWithZeroOtherFormsLanguage(language);
  });

  describe("Thai", () => {
    const language = pluralizationRuleFor("th");
    anOrdinaryPluralizationRule(language);
    otherFormLanguage(language);
  });

  describe("Turkish", () => {
    const language = pluralizationRuleFor("tr");
    anOrdinaryPluralizationRule(language);
    oneOtherFormsLanguage(language);
  });

  describe("Ukrainian", () => {
    const language = pluralizationRuleFor("uk");
    anOrdinaryPluralizationRule(language);
    eastSlavic(language);
  });

  describe("Vietnamese", () => {
    const language = pluralizationRuleFor("vi");
    anOrdinaryPluralizationRule(language);
    otherFormLanguage(language);
  });

  describe("Welsh", () => {
    const language = pluralizationRuleFor("cy");
    const { rule, pluralKeys } = language;
    anOrdinaryPluralizationRule(language);
    it('has "zero", "one", "two", "few", "many" and "other" plural keys', async () => {
      expect((await pluralKeys()).length).toBe(6);
      expect(await pluralKeys()).toInclude(
        Symbol.for("zero"),
        Symbol.for("one"),
        Symbol.for("two"),
        Symbol.for("few"),
        Symbol.for("many"),
        Symbol.for("other"),
      );
    });

    it("detects that 0 in category 'zero'", async () => {
      expect((await rule())(0)).toBe(":zero");
    });

    it("detects that 1 in category 'one'", async () => {
      expect((await rule())(1)).toBe(":one");
    });

    it("detects that 2 in category 'two'", async () => {
      expect((await rule())(2)).toBe(":two");
    });

    it("detects that 3 in category 'few'", async () => {
      expect((await rule())(3)).toBe(":few");
    });

    it("detects that 6 in category 'many'", async () => {
      expect((await rule())(6)).toBe(":many");
    });

    for (const count of [0.3, 1.2, 2.2, 4, 5, 7, 8.5, null, "abc"]) {
      it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
        expect((await rule())(count)).toBe(":other");
      });
    }
  });

  describe("Wolof", () => {
    const language = pluralizationRuleFor("wo");
    anOrdinaryPluralizationRule(language);
    otherFormLanguage(language);
  });
});
