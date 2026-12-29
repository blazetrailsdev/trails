import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { DeliveryMethod, LetterOpener } from "@blazetrails/letter-opener";
import { describe, expectTypeOf, it } from "vitest";

describe("LetterOpener", () => {
  it("is configured in a block", () => {
    LetterOpener.configure((config) => {
      expectTypeOf(config.location).toEqualTypeOf<string | Pathname | null>();
      config.messageTemplate = "light";
    });
  });

  it("delivers to a location", () => {
    new DeliveryMethod({ location: "/tmp/letter_opener" });
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of Symbol into Integer
    new DeliveryMethod(1);
  });
});
