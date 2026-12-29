import * as I18n from "@blazetrails/i18n";
import { describe, expectTypeOf, it } from "vitest";

describe("I18n", () => {
  it("reads and sets the locale", () => {
    expectTypeOf(I18n.defaultLocale()).toEqualTypeOf<string>();
    expectTypeOf(I18n.availableLocales()).toEqualTypeOf<string[]>();
    expectTypeOf(I18n.exists("greeting")).toEqualTypeOf<boolean>();
  });

  it("answers what its block does", () => {
    expectTypeOf(I18n.withLocale("de", () => 1)).toEqualTypeOf<number>();
    // @ts-expect-error Ruby raises I18n::InvalidLocale: 1 is not a valid locale
    I18n.withLocale(1, () => 1);
  });
});
