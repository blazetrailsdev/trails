import { ROTP } from "@blazetrails/rotp";
import { describe, expectTypeOf, it } from "vitest";

describe("TOTP", () => {
  const totp = new ROTP.TOTP("base32secret3232", { issuer: "My Service" });

  it("answers the code, and the time of the step that matched or nil", () => {
    expectTypeOf(totp.now()).toEqualTypeOf<string>();
    expectTypeOf(totp.at(0)).toEqualTypeOf<string>();
    expectTypeOf(totp.verify("492039", { driftBehind: 15 })).toEqualTypeOf<number | null>();
    expectTypeOf(totp.provisioningUri("alice@google.com")).toEqualTypeOf<string>();
  });

  it("rejects a code that is not a string", () => {
    // @ts-expect-error Ruby raises ArgumentError: `otp` should be a String
    totp.verify(492039);
  });
});

describe("HOTP", () => {
  const hotp = new ROTP.HOTP("base32secretkey3232");

  it("answers the code, and the counter that matched or nil", () => {
    expectTypeOf(hotp.at(0)).toEqualTypeOf<string>();
    expectTypeOf(hotp.verify("316439", 1401, { retries: 3 })).toEqualTypeOf<number | null>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 1, expected 2)
    hotp.verify("316439");
  });
});

describe("Base32", () => {
  it("answers a secret", () => {
    expectTypeOf(ROTP.Base32.random()).toEqualTypeOf<string>();
    expectTypeOf(ROTP.Base32.decode("ABCD")).toEqualTypeOf<Uint8Array>();
  });
});
