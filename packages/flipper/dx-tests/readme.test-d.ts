import { Flipper } from "@blazetrails/flipper";
import { describe, expectTypeOf, it } from "vitest";

describe("Actor", () => {
  it("wraps an id", () => {
    const actor = new Flipper.Actor("User;1");
    expectTypeOf(actor.flipperId).toEqualTypeOf<unknown>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1..2)
    new Flipper.Actor();
  });
});

describe("Typecast", () => {
  it("answers the type it casts to", () => {
    expectTypeOf(Flipper.Typecast.toBoolean("true")).toEqualTypeOf<boolean>();
    expectTypeOf(Flipper.Typecast.toInteger("1")).toEqualTypeOf<number | bigint>();
    expectTypeOf(Flipper.Typecast.toSet(["a"])).toEqualTypeOf<Set<string>>();
  });
});
