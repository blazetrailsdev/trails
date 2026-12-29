import { DeliveryMethod, LetterOpener } from "@blazetrails/letter-opener";
import { describe, expectTypeOf, it } from "vitest";

describe("LetterOpener", () => {
  it("is configured in a block", () => {
    LetterOpener.configure((config) => {
      expectTypeOf(config.location).not.toBeAny();
      config.messageTemplate = "light";
    });
  });

  it("delivers to a location", () => {
    new DeliveryMethod({ location: "/tmp/letter_opener" });
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'to_s' path for a number
    new DeliveryMethod({ location: 1 });
  });
});
