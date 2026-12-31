import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { describe, expect, it } from "vitest";
import { ClientData, COSE, Encoders, PublicKey } from "../lib/index.js";
import { bytes } from "./spec-helper.js";
import { seeds } from "./support/seeds.js";

const { Base64Encoder, Base64UrlEncoder } = Encoders;

describe("PublicKey", () => {
  const uncompressedPointPublicKey = Base64Encoder.decode(
    seeds.u2fMigration.storedCredential.publicKey,
  );
  const cosePublicKey = Base64UrlEncoder.decode(
    "pQECAyYgASFYIPJKd_-Rl0QtQwbLggjGC_EbUFIMriCkdc2yuaukkBuNIlggaBsBjCwnMzFL7OUGJNm4b-HVpFNUa_NbsHGARuYKHfU",
  );

  describe(".deserialize", () => {
    describe("when invalid public key", () => {
      it("should fail", () => {
        expect(() => PublicKey.deserialize(bytes("invalidinvalid"))).toThrow(
          COSE.MalformedKeyError,
        );
      });
    });
  });

  describe("#pkey", () => {
    describe("when public key stored in uncompressed point format", () => {
      it("should return ssl pkey", () => {
        expect(PublicKey.deserialize(uncompressedPointPublicKey).pkey()).toBeInstanceOf(
          OpenSSL.PKey.EC,
        );
      });
    });

    describe("when public key stored in cose format", () => {
      it("should return ssl pkey", () => {
        expect(PublicKey.deserialize(cosePublicKey).pkey()).toBeInstanceOf(OpenSSL.PKey.EC);
      });
    });
  });

  describe("#cose_key", () => {
    describe("when public key stored in uncompressed point format", () => {
      it("should return EC2 cose key", () => {
        expect(PublicKey.deserialize(uncompressedPointPublicKey).coseKey).toBeInstanceOf(
          COSE.Key.EC2,
        );
      });
    });

    describe("when public key stored in cose format", () => {
      it("should return cose key", () => {
        expect(PublicKey.deserialize(cosePublicKey).coseKey).toBeInstanceOf(COSE.Key.Base);
      });
    });
  });

  describe("#alg", () => {
    describe("when public key stored in uncompressed point format", () => {
      it("should return ES256 cose algorithm id", () => {
        expect(PublicKey.deserialize(uncompressedPointPublicKey).alg()).toBe(
          COSE.Algorithm.byName("ES256")!.id,
        );
      });
    });

    describe("when public key stored in cose format", () => {
      it("should return cose algorithm id", () => {
        expect(PublicKey.deserialize(cosePublicKey).alg()).toBeTypeOf("number");
      });
    });
  });

  describe("#verify", () => {
    describe("when public key stored in uncompressed point format", () => {
      describe("when signature was signed with public key", () => {
        const { response } = seeds.u2fMigration.assertion;
        const signature = Base64Encoder.decode(response.signature);
        const authenticatorData = Base64Encoder.decode(response.authenticatorData);
        const clientDataHash = new ClientData(Base64Encoder.decode(response.clientDataJson)).hash();
        const verificationData = concat(authenticatorData, clientDataHash);

        it("should verify", () => {
          expect(
            PublicKey.deserialize(uncompressedPointPublicKey).verify(signature, verificationData),
          ).toBeTruthy();
        });
      });
    });

    describe("when public key stored in cose format", () => {
      const toBeSigned = "data";
      const es256 = COSE.Algorithm.find("ES256")!.hashFunction!;
      const key = OpenSSL.PKey.EC.generate("prime256v1");
      const webauthnPublicKey = (alg = -7) => {
        const coseKey = COSE.Key.EC2.fromPkey(key.publicKey!);
        coseKey.alg = alg;
        return new PublicKey({ coseKey });
      };

      it("works", () => {
        const signature = key.sign(es256, toBeSigned);
        expect(webauthnPublicKey().verify(signature, toBeSigned)).toBeTruthy();
      });

      describe("when it was signed using a different hash algorithm", () => {
        it("fails", () => {
          const signature = key.sign("SHA1", toBeSigned);
          expect(webauthnPublicKey().verify(signature, toBeSigned)).toBeFalsy();
        });
      });

      describe("when it was signed with a different key", () => {
        it("fails", () => {
          const signature = OpenSSL.PKey.EC.generate("prime256v1").sign(es256, toBeSigned);
          expect(webauthnPublicKey().verify(signature, toBeSigned)).toBeFalsy();
        });
      });

      describe("when it was signed over different data", () => {
        it("fails", () => {
          const signature = key.sign(es256, "different data");
          expect(webauthnPublicKey().verify(signature, toBeSigned)).toBeFalsy();
        });
      });

      describe("when public key algorithm is not in COSE", () => {
        it("fails", () => {
          const signature = key.sign(es256, toBeSigned);
          expect(() => webauthnPublicKey(-1).verify(signature, toBeSigned)).toThrow(
            new PublicKey.UnsupportedAlgorithm(
              "The public key algorithm -1 is not among the available COSE algorithms",
            ),
          );
        });
      });
    });
  });
});
