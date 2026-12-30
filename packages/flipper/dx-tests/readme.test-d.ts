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

describe("isEnabled", () => {
  it("answers a promise, which is a type error as a condition", async () => {
    // @ts-expect-error TS2801: this condition will always return true since this Promise is always defined
    if (Flipper.isEnabled("search")) return; // eslint-disable-line @typescript-eslint/no-misused-promises
    // @ts-expect-error TS2801: this condition will always return true since this Promise is always defined
    if (Flipper.feature("search").isEnabled()) return; // eslint-disable-line @typescript-eslint/no-misused-promises
    if (await Flipper.isEnabled("search", new Flipper.Actor("User;1"))) return;
    expectTypeOf(Flipper.isEnabled("search")).toEqualTypeOf<Promise<boolean>>();
  });
});
