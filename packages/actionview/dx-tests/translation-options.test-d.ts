import type { l, t } from "@blazetrails/actionview/helpers/translation-helper";
import type { LocalizeOptions, TranslateOptions } from "@blazetrails/activesupport";
import { describe, expectTypeOf, it } from "vitest";

declare const view: { t: OmitThisParameter<typeof t>; l: OmitThisParameter<typeof l> };
declare const untyped: Record<string, unknown>;

describe("the options of a translation helper", () => {
  it("takes the keys I18n reads, and any interpolated value", () => {
    view.t("posts.count", { count: 3, default: "None", author: "Ann" });
    view.t("posts.count", { default: [":posts.other", "None"], scope: "blog", locale: "de" });
    view.t("posts.count", { raise: true, exceptionHandler: null });
    view.l(new Date(), { format: ":short", locale: "de" });
  });

  it("rejects a wrong value for a key I18n reads", () => {
    // @ts-expect-error raise is a flag
    view.t("posts.count", { raise: "yes" });
    // @ts-expect-error locale is a name
    view.l(new Date(), { locale: 5 });
  });

  it("accepts a variable whose keys are not known", () => {
    view.t("posts.count", untyped);
    view.l(new Date(), untyped);
  });

  it("shares the two types I18n exports", () => {
    expectTypeOf<NonNullable<Parameters<typeof view.t>[1]>>().toEqualTypeOf<TranslateOptions>();
    expectTypeOf<NonNullable<Parameters<typeof view.l>[1]>>().toEqualTypeOf<LocalizeOptions>();
  });
});
