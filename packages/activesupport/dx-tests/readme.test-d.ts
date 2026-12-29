import {
  Duration,
  HashWithIndifferentAccess,
  isBlank,
  Notifications,
  SafeBuffer,
  underscore,
} from "@blazetrails/activesupport";
import { describe, expectTypeOf, it } from "vitest";

describe("core extensions", () => {
  it("answer their Ruby types", () => {
    expectTypeOf(isBlank(" ")).toEqualTypeOf<boolean>();
    expectTypeOf(underscore("ActiveModel")).toEqualTypeOf<string>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'underscore' for an Integer
    underscore(1);
  });
});

describe("values", () => {
  it("hold their own types", () => {
    expectTypeOf(Duration.minutes(5)).toEqualTypeOf<Duration>();
    expectTypeOf(new SafeBuffer("a").toString()).toEqualTypeOf<string>();
    expectTypeOf(new HashWithIndifferentAccess<number>({ a: 1 }).get("a")).toEqualTypeOf<
      number | undefined
    >();
  });
});

describe("Notifications", () => {
  it("answers what its block does", () => {
    expectTypeOf(Notifications.instrument("render", { extra: 1 }, () => 1)).toEqualTypeOf<number>();
  });
});
