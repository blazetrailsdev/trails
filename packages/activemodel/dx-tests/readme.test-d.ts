import { Model, type Errors } from "@blazetrails/activemodel";
import { describe, expectTypeOf, it } from "vitest";

class Person extends Model {
  declare name: string;

  static {
    this.validates("name", { presence: true, length: { maximum: 100 } });
  }
}

describe("Model", () => {
  const person = new Person({ name: "bob" });

  it("validates", () => {
    expectTypeOf(person.isValid()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(person.validateBang()).toEqualTypeOf<Promise<true>>();
  });

  it("reads its errors", () => {
    expectTypeOf(person.errors).toMatchTypeOf<Errors<object>>();
    expectTypeOf(person.errors.get("name")).toEqualTypeOf<string[]>();
    expectTypeOf(person.errors.fullMessages).toEqualTypeOf<string[]>();
    expectTypeOf(person.errors.isEmpty()).toEqualTypeOf<boolean>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'to_sym' for an Integer
    person.errors.add(1, "invalid");
  });
});
