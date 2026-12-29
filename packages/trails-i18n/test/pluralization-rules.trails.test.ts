import { describe, expect, it } from "vitest";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { toF } from "@blazetrails/ruby-compat/numeric";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { EastSlavic } from "../lib/common-pluralizations/east-slavic.js";
import { OneFewOther } from "../lib/common-pluralizations/one-few-other.js";
import { OneOther } from "../lib/common-pluralizations/one-other.js";
import { OneTwoOther } from "../lib/common-pluralizations/one-two-other.js";
import { OneUptoTwoOther } from "../lib/common-pluralizations/one-upto-two-other.js";
import { OneWithZeroOther } from "../lib/common-pluralizations/one-with-zero-other.js";
import { Other } from "../lib/common-pluralizations/other.js";
import { Romanian } from "../lib/common-pluralizations/romanian.js";
import { WestSlavic } from "../lib/common-pluralizations/west-slavic.js";
import * as Pluralization from "../lib/pluralization.js";

const COUNTS: [string, unknown][] = [
  ["-1", -1],
  ["-2", -2],
  ["-5", -5],
  ["-11", -11],
  ["-21", -21],
  ["0", 0],
  ["1", 1],
  ["1.5", 1.5],
  ["0.21", 0.21],
  ["0.11", 0.11],
  ["1.21", 1.21],
  ["-1.5", -1.5],
  ["1e-7", 1e-7],
  ["2**70 + 1", 2n ** 70n + 1n],
  ['BigDecimal("1.5")', new BigDecimal("1.5")],
  ['BigDecimal("2")', new BigDecimal("2")],
  ["(1/2)", new Rational(1, 2)],
  ["(3/1)", new Rational(3, 1)],
  ["nil", null],
  ['"1"', "1"],
  ["2", 2],
  ["3", 3],
  ["5", 5],
  ["6", 6],
  ["11", 11],
  ["12", 12],
  ["14", 14],
  ["19", 19],
  ["21", 21],
  ["22", 22],
  ["100", 100],
  ["101", 101],
  ["102", 102],
  ["103", 103],
  ["111", 111],
  ["1.0", toF(1)],
  ["2.0", toF(2)],
  ["3.0", toF(3)],
  ["1000000", 1_000_000],
];

const RULES = {
  ...Pluralization,
  EastSlavic,
  OneFewOther,
  OneOther,
  OneTwoOther,
  OneUptoTwoOther,
  OneWithZeroOther,
  Other,
  Romanian,
  WestSlavic,
};

const RUBY: Record<keyof typeof RULES, string> = {
  Arabic:
    "many many many many many zero one other other other other other other many other two other few other other two few few few many many many many many many other other other few many one two few other",
  EastSlavic:
    "many many many many many many one other other other other other other many other few other few other other few few many many many many many many one few many one few few many one few few many",
  Icelandic:
    "other other other other other other one other other other other other other other other other other other other other other other other other other other other other one other other one other other other one other other other",
  Latvian:
    "other other other other other other one other other other other other other other other other other other other other other other other other other other other other one other other one other other other one other other other",
  Lithuanian:
    "few few few few few other one other other other other other other few other few other few other other few few few few other other other other one few other one few few other one few few other",
  Macedonian:
    "other other other other other other one other other other other other other other other other other other other other other other other other other other other other one other other one other other other one other other other",
  OneFewOther:
    "other other other other other other one other one other one other one other other few other few other other few few other other other other other other one few other one few few other one few few other",
  OneOther:
    "other other other other other other one other other other other other other other other other other other other other other other other other other other other other other other other other other other other one other other other",
  OneTwoOther:
    "other other other other other other one other other other other other other other other two other other other other two other other other other other other other other other other other other other other one two other other",
  OneUptoTwoOther:
    "other other other other other one one one one one one other one other one other one other other other other other other other other other other other other other other other other other other one other other other",
  OneWithZeroOther:
    "other other other other other one one other other other other other other other other other other other other other other other other other other other other other other other other other other other other one other other other",
  Other:
    "other other other other other other other other other other other other other other other other other other other other other other other other other other other other other other other other other other other other other other other",
  Polish:
    "many many many many many many one other other other other other other many other few other few other other few few many many many many many many many few many many few few many one few few many",
  Romanian:
    "other other other other other few one other other other other other other other other few other few other other few few few few few few few few other other other few few few few one few few other",
  ScottishGaelic:
    "other other other other other other one one other other one other other other one two other few other other two few few few one two few few other other other other other other other one two few other",
  Slovenian:
    "other other other other other other one other other other other other other other other two other few other other two few other other other other other other other other other one two few other one two few other",
  UpperSorbian:
    "other other other other other other one other other other other other other other other two other few other other two few other other other other other other other other other one two few other one two few other",
  Welsh:
    "other other other other other zero one other other other other other other other other two other few other other two few other many other other other other other other other other other other other one two few other",
  WestSlavic:
    "other other other other other other one other other other other other other other other few other few other other few few other other other other other other other other other other other other other one few few other",
};

describe("plural rules", () => {
  it.each(Object.keys(RUBY) as (keyof typeof RULES)[])("%s answers as Ruby does", (name) => {
    const rule = RULES[name].rule();
    const isAnswered = ([, count]: (typeof COUNTS)[number]) =>
      !(name === "OneFewOther" && count instanceof Rational);
    const keys = RUBY[name].split(" ").filter((_key, i) => isAnswered(COUNTS[i]));
    expect(COUNTS.filter(isAnswered).map(([title, count]) => `${title}: ${rule(count)}`)).toEqual(
      COUNTS.filter(isAnswered).map(([title], i) => `${title}: :${keys[i]}`),
    );
  });

  it("OneFewOther reads the 16 digits Float#to_d keeps", () => {
    expect(OneFewOther.rule()(1.0000000000000002)).toBe(":other");
    expect(OneFewOther.rule()(100.00000000000001)).toBe(":other");
  });

  it("OneFewOther refuses a Rational, whose to_d requires a precision", () => {
    const rationals = COUNTS.filter(([, count]) => count instanceof Rational);
    expect(rationals).not.toHaveLength(0);
    for (const [title, count] of rationals) {
      expect(() => OneFewOther.rule()(count), title).toThrow(
        "wrong number of arguments (given 0, expected 1)",
      );
    }
  });

  it("withLocale answers the locale's keys and rule", () => {
    expect(EastSlavic.withLocale("ru")).toEqual({
      ru: {
        i18n: {
          plural: {
            keys: ["one", "few", "many", "other"].map((key) => Symbol.for(key)),
            rule: expect.any(Function),
          },
        },
      },
    });
    expect(Object.keys(OneOther.withLocale("pt-BR"))).toEqual(["pt-BR"]);
  });
});
