import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { SignatureAlgorithm } from "../../../lib/openssl/signature-algorithm.js";

const { ECDSA } = SignatureAlgorithm;
type Parameters = ConstructorParameters<typeof ECDSA>[0];

const toBeSigned = "to-be-signed";

function build(signer: Parameters = {}, verifier: Parameters = signer) {
  const signerAlgorithm = new ECDSA(signer);
  const signingKey = signerAlgorithm.generateSigningKey();
  return { signerAlgorithm, signingKey, verifierAlgorithm: new ECDSA(verifier) };
}

function itWorks(algorithmParameters: Parameters) {
  const { signerAlgorithm, signingKey, verifierAlgorithm } = build(algorithmParameters);
  const signature = signerAlgorithm.sign(toBeSigned);
  const verifyKeyString = signingKey.verifyKey().serialize();

  verifierAlgorithm.verifyKey = ECDSA.VerifyKey.deserialize(verifyKeyString);
  expect(verifierAlgorithm.verify(signature, toBeSigned)).toBeTruthy();
}

describe("OpenSSL::SignatureAlgorithm::ECDSA", () => {
  describe("default curve", () => {
    describe("default hash_function", () => {
      it("picks P-256 and SHA256", () => {
        const { signerAlgorithm } = build();
        expect(signerAlgorithm.curve).toBe("prime256v1");
        expect(signerAlgorithm.hashFunction).toBe("SHA256");
      });

      it("works", () => {
        itWorks({});
      });
    });

    describe("SHA-256", () => {
      it("picks P-256 curve", () => {
        expect(new ECDSA({ hashFunction: "SHA256" }).curve).toBe("prime256v1");
      });

      it("works", () => {
        itWorks({ hashFunction: "SHA256" });
      });
    });

    describe("SHA-384", () => {
      it("picks P-384 curve", () => {
        expect(new ECDSA({ hashFunction: "SHA384" }).curve).toBe("secp384r1");
      });

      it("works", () => {
        itWorks({ hashFunction: "SHA384" });
      });
    });

    describe("SHA-512", () => {
      it("picks P-521 curve", () => {
        expect(new ECDSA({ hashFunction: "SHA512" }).curve).toBe("secp521r1");
      });

      it("works", () => {
        itWorks({ hashFunction: "SHA512" });
      });
    });
  });

  describe("P-256 curve", () => {
    it("picks SHA256", () => {
      expect(new ECDSA({ curve: "prime256v1" }).hashFunction).toBe("SHA256");
    });

    it("works", () => {
      itWorks({ curve: "prime256v1" });
    });
  });

  describe("P-384 curve", () => {
    it("picks SHA384", () => {
      expect(new ECDSA({ curve: "secp384r1" }).hashFunction).toBe("SHA384");
    });

    it("works", () => {
      itWorks({ curve: "secp384r1" });
    });
  });

  describe("P-521 curve", () => {
    it("picks SHA512", () => {
      expect(new ECDSA({ curve: "secp521r1" }).hashFunction).toBe("SHA512");
    });

    it("works", () => {
      itWorks({ curve: "secp521r1" });
    });
  });

  describe("secp256k1 curve", () => {
    it("picks SHA256", () => {
      expect(new ECDSA({ curve: "secp256k1" }).hashFunction).toBe("SHA256");
    });

    it("works", () => {
      itWorks({ curve: "secp256k1" });
    });
  });

  describe("when signer and verifier algorithms are different", () => {
    it("fail when setting the verify key", () => {
      const { signingKey, verifierAlgorithm } = build(
        { curve: "secp384r1" },
        { curve: "secp521r1" },
      );
      const verifyKeyString = signingKey.verifyKey().serialize();

      const set = () => {
        verifierAlgorithm.verifyKey = ECDSA.VerifyKey.deserialize(verifyKeyString);
      };
      expect(set).toThrow(SignatureAlgorithm.VerifyKeyError);
      expect(set).toThrow("Incompatible verify key for algorithm");
    });
  });

  it("works for raw (non DER) signature", () => {
    const { signerAlgorithm, signingKey, verifierAlgorithm } = build();
    const signature = signerAlgorithm.sign(toBeSigned);
    const byteLength = ECDSA.BYTE_LENGTH;
    const integerLength = Math.floor((signingKey.group.degree + byteLength - 1) / byteLength);
    const rawSignature = Uint8Array.fromHex(
      (OpenSSL.ASN1.decode(signature).value as { value: InstanceType<typeof OpenSSL.BN> }[])
        .map((v) =>
          v.value
            .toS(2)
            .toHex()
            .padStart(integerLength * 2, "0"),
        )
        .join(""),
    );

    const verifyKeyString = signingKey.verifyKey().serialize();

    verifierAlgorithm.verifyKey = ECDSA.VerifyKey.deserialize(verifyKeyString);
    expect(verifierAlgorithm.verify(rawSignature, toBeSigned)).toBeTruthy();
  });
});
