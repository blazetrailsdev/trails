import type { Base as ViewBase } from "@blazetrails/actionview";
import { Devise } from "@blazetrails/devise";
import { DeviseI18n } from "@blazetrails/devise-i18n";
import type { Engine } from "@blazetrails/trailties/engine";
import type { Trailtie } from "@blazetrails/trailties/trailtie";
import { describe, expectTypeOf, it } from "vitest";

describe("DeviseI18n", () => {
  it("adds no option to Devise.setup", () => {
    Devise.setup((config) => {
      expectTypeOf(config.I18n.name).toEqualTypeOf<string>();
      // @ts-expect-error the locales are I18n's, as config.i18n.availableLocales
      config.availableLocales = ["en"];
    });
  });

  it("types its engine and trailtie", () => {
    expectTypeOf<InstanceType<NonNullable<typeof DeviseI18n.Engine>>>().toExtend<Engine>();
    expectTypeOf<InstanceType<NonNullable<typeof DeviseI18n.Trailtie>>>().toExtend<Trailtie>();
  });

  it("types the helper it adds to every view", () => {
    expectTypeOf<ViewBase["deviseI18nFixModelNameCase"]>().toEqualTypeOf<
      (text: string, options: { i18nKey: string }) => string
    >();
  });
});
