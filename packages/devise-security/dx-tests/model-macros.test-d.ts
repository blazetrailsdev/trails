import type { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-security";
import type { CLASS_METHODS } from "@blazetrails/devise-security/model-macros.js";
import { describe, expectTypeOf, it } from "vitest";

describe("the devise class macro's registration", () => {
  it("names every class method of each module", () => {
    type Named = {
      -readonly [Module in keyof typeof CLASS_METHODS]: (typeof CLASS_METHODS)[Module][number];
    };
    expectTypeOf<Named>().toEqualTypeOf<{
      expirable: keyof Devise.Models.Expirable.ClassMethods;
      paranoidVerification: never;
      passwordArchivable: keyof Devise.Models.PasswordArchivable.ClassMethods;
      passwordExpirable: keyof Devise.Models.PasswordExpirable.ClassMethods;
      secureValidatable: keyof Devise.Models.SecureValidatable.ClassMethods;
      securityQuestionable: never;
      sessionLimitable: never;
    }>();
  });
});
