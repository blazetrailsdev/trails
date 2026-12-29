import { FlashResponder, Responder } from "@blazetrails/responders";
import { describe, expectTypeOf, it } from "vitest";

declare const responder: Responder;

describe("Responder", () => {
  it("answers what the request was", () => {
    expectTypeOf(responder.isGet()).toEqualTypeOf<boolean>();
    expectTypeOf(Responder.errorStatus).toEqualTypeOf<string | number>();
    expectTypeOf(FlashResponder).not.toBeAny();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'to_sym' for nil
    Responder.errorStatus = null;
  });
});
