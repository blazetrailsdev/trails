import { Base } from "@blazetrails/activerecord";
import { describe, expectTypeOf, it } from "vitest";

class User extends Base {
  static {
    this.attribute("email", "string");
    this.attribute("age", "integer");
    this.normalizes("email", { with: (email) => email.trim().toLowerCase() });
    this.normalizes("email", { with: (email: string) => email.trim() });
    this.normalizes("email", {
      applyToNil: true,
      with: (email) => {
        expectTypeOf(email).toEqualTypeOf<string | null>();
        return email ?? "";
      },
    });
    this.normalizes("email", "age", {
      with: (value) => {
        expectTypeOf(value).toEqualTypeOf<string | number>();
        return value;
      },
    });
    this.normalizes("undeclared", { with: (value) => String(value) });
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'trimm' for a String
    this.normalizes("email", { with: (email) => email.trimm() });
  }
}

describe("normalizes", () => {
  it("types the value by the attribute", () => {
    expectTypeOf(User.normalizes).returns.toEqualTypeOf<void>();
  });
});
