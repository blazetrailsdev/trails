import { describe, expectTypeOf, it } from "vitest";
import { Trails } from "@blazetrails/trailties";

declare module "@blazetrails/trailties" {
  interface ConfigurationRegistry {
    appVersion: string;
  }
  interface CustomRegistry {
    payment: { retries: number };
  }
}

describe("an app declares the types of its own config settings", () => {
  const config = Trails.application!.config;

  it("types a setting on config", () => {
    expectTypeOf(config.appVersion).toEqualTypeOf<string>();
    expectTypeOf(Trails.configuration!.appVersion).toEqualTypeOf<string>();
    config.appVersion = "1.0";
    // @ts-expect-error the setting is declared as a string
    config.appVersion = 1;
    // @ts-expect-error the setting is not declared
    void config.undeclaredSetting;
  });

  it("types a setting on config.x", () => {
    expectTypeOf(config.x.payment.retries).toEqualTypeOf<number>();
    expectTypeOf(Trails.configuration!.x.payment).toEqualTypeOf<{ retries: number }>();
    config.x.payment.retries = 3;
    // @ts-expect-error the setting is declared as a number
    config.x.payment.retries = "3";
    expectTypeOf(config.x.undeclaredSetting).toBeAny();
  });
});
