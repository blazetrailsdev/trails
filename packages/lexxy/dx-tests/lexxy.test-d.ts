import { Lexxy } from "@blazetrails/lexxy";
import { describe, expectTypeOf, it } from "vitest";

describe("Lexxy", () => {
  it("replaces Action Text's default editor", () => {
    expectTypeOf(Lexxy.overrideActionTextDefaults()).toEqualTypeOf<void>();
    expectTypeOf(Lexxy.isSupportsEditorAdapter()).toEqualTypeOf<boolean>();
    expectTypeOf(Lexxy.VERSION).toExtend<string>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 1, expected 0)
    Lexxy.overrideActionTextDefaults(true);
  });
});
