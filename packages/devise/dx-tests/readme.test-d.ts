import { Devise, ParameterFilter, type Mapping } from "@blazetrails/devise";
import { describe, expectTypeOf, it } from "vitest";

describe("Devise", () => {
  it("is configured in a block", () => {
    Devise.setup((config) => {
      config.stretches = 12;
      config.emailRegexp = /@/;
      // @ts-expect-error Ruby raises ArgumentError: comparison of Range with String failed
      config.passwordLength = "6..128";
    });
  });

  it("answers its mappings", () => {
    expectTypeOf(Devise.mappings).not.toBeAny();
    expectTypeOf(Devise.friendlyToken()).toEqualTypeOf<string>();
    expectTypeOf<Mapping["name"]>().toEqualTypeOf<string>();
    expectTypeOf(new ParameterFilter(["email"], [])).not.toBeAny();
  });
});
