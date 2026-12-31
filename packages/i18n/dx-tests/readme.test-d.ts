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

describe("Config#exceptionHandler", () => {
  it("types what a callable handler is given", () => {
    const config = new I18n.Config();
    config.exceptionHandler = {
      call: (exception, locale) => `${exception.message} ${String(locale)}`,
    };
    config.exceptionHandler = (exception) => exception.message;
    config.exceptionHandler = class {
      static call(exception: Error) {
        return exception.message;
      }
    };
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'msg' for an ArgumentError
    config.exceptionHandler = { call: (exception) => exception.msg };
  });
});
