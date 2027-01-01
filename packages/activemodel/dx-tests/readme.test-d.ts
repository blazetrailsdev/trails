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
    expectTypeOf(person.errors.added("name", ":too_short", { count: 3 })).toEqualTypeOf<boolean>();
    person.errors.add("name", ":too_short", { count: 3, message: "is short", strict: true });
    person.errors.asJson({ fullMessages: true });
    person.errors.asJson(null);
    // @ts-expect-error allowNil is a flag
    person.errors.add("name", ":too_short", { allowNil: "yes" });
    // @ts-expect-error allowNil is a flag
    person.errors.added("name", ":too_short", { allowNil: "yes" });
    // @ts-expect-error `fullMessage` is misspelt
    person.errors.asJson({ fullMessage: true });
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'to_sym' for an Integer
    person.errors.add(1, "invalid");
  });
});
