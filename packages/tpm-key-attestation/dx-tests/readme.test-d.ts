import { ALG_RSASSA, ALG_SHA256, KeyAttestation } from "@blazetrails/tpm-key-attestation";
import { RSAPSS } from "@blazetrails/tpm-key-attestation/openssl/signature-algorithm";
import { describe, expectTypeOf, it } from "vitest";

describe("tpm-key-attestation", () => {
  it("answers whether the TPM made the key", () => {
    const bytes = new Uint8Array();
    const attestation = new KeyAttestation(bytes, bytes, bytes, [bytes], bytes, {
      signatureAlgorithm: ALG_RSASSA,
      hashAlgorithm: ALG_SHA256,
    });
    expectTypeOf(attestation.isValid()).toEqualTypeOf<boolean>();
  });

  it("names the hash of a signature algorithm", () => {
    expectTypeOf(new RSAPSS({ hashFunction: "SHA256" }).hashFunction).toEqualTypeOf<string>();
  });
});
