import { Model } from "@blazetrails/activemodel";
import { EmailValidator } from "@blazetrails/email-validator";
import { describe, expectTypeOf, it } from "vitest";

describe("EmailValidator", () => {
  it("answers whether each check is on", () => {
    const validator = new EmailValidator({ attributes: ["email"], mx: true });
    expectTypeOf(validator.isValidateMx()).toEqualTypeOf<boolean>();
    expectTypeOf(validator.isHasMx("example.com")).toEqualTypeOf<Promise<boolean>>();
  });

  it("validates a model's attribute", () => {
    class User extends Model {
      static {
        this.validates("email", { email: { mx: true, message: "is not an address" } });
      }
    }
    expectTypeOf(new User().isValid()).toEqualTypeOf<Promise<boolean>>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'match' for an Integer
    new EmailValidator({ attributes: ["email"] }).isHasMx(1);
  });
});
