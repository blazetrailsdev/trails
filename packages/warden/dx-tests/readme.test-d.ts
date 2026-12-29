import { Manager, Proxy, StrategiesBase as Base } from "@blazetrails/warden";
import { describe, expectTypeOf, it } from "vitest";

declare const warden: Proxy;

describe("Proxy", () => {
  it("answers the user it authenticates", () => {
    expectTypeOf(warden.isAuthenticated("user")).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(warden.logout("user")).not.toBeAny();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1+)
    warden.setUser();
  });
});

describe("Manager", () => {
  it("wraps an app", () => {
    new Manager(
      () => [200, {}, []],
      (config) => {
        config.failureApp = () => [401, {}, []];
      },
    );
    expectTypeOf(Base.prototype.isValid).returns.not.toBeAny();
  });
});
