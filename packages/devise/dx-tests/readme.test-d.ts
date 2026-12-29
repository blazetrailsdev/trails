import { Devise, ParameterFilter, type Mapping } from "@blazetrails/devise";
import { describe, expectTypeOf, it } from "vitest";

describe("Devise", () => {
  it("is configured in a block", () => {
    Devise.setup((config) => {
      config.stretches = 12;
      config.emailRegexp = /@/;
      // @ts-expect-error Validatable raises NoMethodError in Ruby: undefined method 'min' for a String
      config.passwordLength = "6..128";
    });
  });

  it("answers its mappings", () => {
    expectTypeOf(Devise.mappings).toEqualTypeOf<Record<string, Mapping>>();
    expectTypeOf(Devise.friendlyToken()).toEqualTypeOf<string>();
    expectTypeOf<Mapping["name"]>().toEqualTypeOf<string>();
    expectTypeOf(new ParameterFilter(["email"], [])).toEqualTypeOf<ParameterFilter>();
  });
});
