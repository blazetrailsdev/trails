import type { Devise } from "@blazetrails/devise";
import type { CLASS_METHODS } from "@blazetrails/devise/model-macros.js";
import { describe, expectTypeOf, it } from "vitest";

describe("the devise class macro's registration", () => {
  it("names every class method of each module", () => {
    type Named = {
      -readonly [Module in keyof typeof CLASS_METHODS]: (typeof CLASS_METHODS)[Module][number];
    };
    expectTypeOf<Named>().toEqualTypeOf<{
      lockable: keyof Devise.Models.Lockable.ClassMethods;
      omniauthable: keyof Devise.Models.Omniauthable.ClassMethods;
      authenticatable: keyof Devise.Models.Authenticatable.ClassMethods;
      databaseAuthenticatable: keyof Devise.Models.DatabaseAuthenticatable.ClassMethods;
      validatable: keyof Devise.Models.Validatable.ClassMethods;
      confirmable: keyof Devise.Models.Confirmable.ClassMethods;
      recoverable: keyof Devise.Models.Recoverable.ClassMethods;
      registerable: keyof Devise.Models.Registerable.ClassMethods;
      rememberable: keyof Devise.Models.Rememberable.ClassMethods;
      timeoutable: keyof Devise.Models.Timeoutable.ClassMethods;
      trackable: never;
    }>();
  });
});
