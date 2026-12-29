import { Engine, Password } from "@blazetrails/bcrypt";
import { describe, expectTypeOf, it } from "vitest";

describe("Password", () => {
  it("creates a hash, and reads its parts", () => {
    const password = Password.create("my password", { cost: 4 });
    expectTypeOf(password).toEqualTypeOf<Password>();
    expectTypeOf(password.version).toEqualTypeOf<string>();
    expectTypeOf(password.cost).toEqualTypeOf<number>();
    expectTypeOf(password.checksum).toEqualTypeOf<string>();
  });

  it("compares with a secret", () => {
    expectTypeOf(new Password("$2a$12$hash").isPassword("my password")).toEqualTypeOf<boolean>();
    expectTypeOf(Password.isValidHash(null)).toEqualTypeOf<boolean>();
  });

  it("rejects a hash that is not a string", () => {
    // @ts-expect-error Ruby raises BCrypt::Errors::InvalidHash: invalid hash
    new Password(42);
  });
});

describe("Engine", () => {
  it("takes nil to restore the default cost", () => {
    Engine.cost = null;
    expectTypeOf(Engine.cost).toEqualTypeOf<number>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'to_i' for an Array
    Engine.generateSalt([12]);
  });
});
