import { FlashResponder, Responder } from "@blazetrails/responders";
import { describe, expectTypeOf, it } from "vitest";

declare const responder: Responder;

describe("Responder", () => {
  it("answers what the request was", () => {
    expectTypeOf(responder.isGet()).toEqualTypeOf<boolean>();
    expectTypeOf(Responder.errorStatus).toEqualTypeOf<string | number>();
    expectTypeOf(FlashResponder.toHtml).returns.toEqualTypeOf<Promise<unknown>>();
    expectTypeOf(FlashResponder.isSetFlashNow).returns.toEqualTypeOf<boolean>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 2..3)
    new Responder();
  });
});
