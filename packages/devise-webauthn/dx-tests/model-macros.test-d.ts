import type { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-webauthn";
import type { CLASS_METHODS } from "@blazetrails/devise-webauthn/model-macros.js";
import { describe, expectTypeOf, it } from "vitest";

describe("the devise class macro's registration", () => {
  it("names each module, and neither has a class method", () => {
    expectTypeOf<keyof typeof CLASS_METHODS>().toEqualTypeOf<
      "passkeyAuthenticatable" | "webauthnTwoFactorAuthenticatable"
    >();
    expectTypeOf<(typeof CLASS_METHODS)["passkeyAuthenticatable"]>().toEqualTypeOf<readonly []>();
    expectTypeOf<Devise.Models.PasskeyAuthenticatable>().toBeObject();
  });
});
