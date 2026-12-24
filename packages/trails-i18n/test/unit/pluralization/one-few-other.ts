import { expect, it } from "vitest";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { toF } from "@blazetrails/ruby-compat/numeric";
import type { Language } from "../../support/pluralization-rule-for.js";

export function oneFewOtherFormsLanguage({ rule }: Language): void {
  for (const count of [
    1, 21, 31, 41, 51, 61, 71, 81, 101, 1001, 0.1, 1.1, 2.1, 3.1, 4.1, 5.1, 6.1, 7.1, 10.1, 100.1,
    1_000.1,
  ]) {
    it(`detects that ${rbInspect(count)} in category 'one'`, async () => {
      expect((await rule())(count)).toBe(":one");
    });
  }

  for (const count of [
    2, 3, 4, 22, 23, 24, 32, 33, 34, 42, 43, 44, 52, 53, 54, 62, 102, 1_002, 0.2, 0.3, 0.4, 1.2,
    1.3, 1.4, 2.2, 2.3, 2.4, 3.2, 3.3, 3.4, 4.2, 4.3, 4.4, 5.2, 10.2, 100.2, 1_000.2,
  ]) {
    it(`detects that ${rbInspect(count)} in category 'few'`, async () => {
      expect((await rule())(count)).toBe(":few");
    });
  }

  for (const count of [
    0,
    5,
    6,
    7,
    17,
    18,
    19,
    100,
    1_000,
    10_000,
    100_000,
    1_000_000,
    toF(0),
    0.5,
    0.6,
    0.7,
    0.8,
    0.9,
    1.5,
    1.6,
    1.7,
    2.5,
    2.6,
    2.7,
    toF(10),
    toF(100),
    toF(1_000),
    toF(10_000),
    toF(100_000),
    toF(1_000_000),
    null,
    "abc",
  ]) {
    it(`detects that ${rbInspect(count)} in category 'other'`, async () => {
      expect((await rule())(count)).toBe(":other");
    });
  }
}
