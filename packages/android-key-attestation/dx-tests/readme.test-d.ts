import { Statement } from "@blazetrails/android-key-attestation";
import { describe, expectTypeOf, it } from "vitest";

describe("android-key-attestation", () => {
  it("raises, so its checks answer true", () => {
    expectTypeOf<Statement["verifyCertificateChain"]>().returns.toEqualTypeOf<true>();
    expectTypeOf<Statement["verifyChallenge"]>().returns.toEqualTypeOf<true>();
  });
});
