import type { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-two-factor";
import type { CLASS_METHODS } from "@blazetrails/devise-two-factor/model-macros.js";
import { describe, expectTypeOf, it } from "vitest";

describe("the devise class macro's registration", () => {
  it("names every class method of each module", () => {
    type Named = {
      -readonly [Module in keyof typeof CLASS_METHODS]: (typeof CLASS_METHODS)[Module][number];
    };
    expectTypeOf<Named>().toEqualTypeOf<{
      twoFactorAuthenticatable: keyof Devise.Models.TwoFactorAuthenticatable.ClassMethods;
      twoFactorBackupable: keyof Devise.Models.TwoFactorBackupable.ClassMethods;
    }>();
  });
});
