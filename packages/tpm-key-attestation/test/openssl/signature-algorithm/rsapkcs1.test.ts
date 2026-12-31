import { describe, expect, it } from "vitest";
import { SignatureAlgorithm } from "../../../lib/openssl/signature-algorithm.js";

const { RSAPKCS1 } = SignatureAlgorithm;
type Parameters = ConstructorParameters<typeof RSAPKCS1>[0];

const toBeSigned = "to-be-signed";

function build(signer: Parameters = {}, verifier: Parameters = signer) {
  const signerAlgorithm = new RSAPKCS1(signer);
  const signingKey = signerAlgorithm.generateSigningKey();
  const verifierAlgorithm = new RSAPKCS1(verifier);
  const signature = signerAlgorithm.sign(toBeSigned);
  const verifyKeyString = signingKey.verifyKey().serialize();

  verifierAlgorithm.verifyKey = RSAPKCS1.VerifyKey.deserialize(verifyKeyString);
  return { signature, verifierAlgorithm };
}

describe("OpenSSL::SignatureAlgorithm::RSAPKCS1", () => {
  describe("without arguments", () => {
    it("picks SHA256", () => {
      expect(new RSAPKCS1().hashFunction).toBe("SHA256");
    });

    it("works", () => {
      const { signature, verifierAlgorithm } = build();
      expect(verifierAlgorithm.verify(signature, toBeSigned)).toBeTruthy();
    });
  });

  describe("with SHA384", () => {
    it("works", () => {
      const { signature, verifierAlgorithm } = build({ hashFunction: "SHA384" });
      expect(verifierAlgorithm.verify(signature, toBeSigned)).toBeTruthy();
    });
  });

  describe("with SHA512", () => {
    it("works", () => {
      const { signature, verifierAlgorithm } = build({ hashFunction: "SHA512" });
      expect(verifierAlgorithm.verify(signature, toBeSigned)).toBeTruthy();
    });
  });

  describe("when signer and verifier algorithms are different", () => {
    it("fail when setting the verify key", () => {
      const { signature, verifierAlgorithm } = build(
        { hashFunction: "SHA256" },
        { hashFunction: "SHA384" },
      );
      const verify = () => verifierAlgorithm.verify(signature, toBeSigned);
      expect(verify).toThrow(SignatureAlgorithm.SignatureVerificationError);
      expect(verify).toThrow("Signature verification failed");
    });
  });
});
