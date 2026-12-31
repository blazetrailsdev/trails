import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { concat } from "../lib/bin-data.js";
import { KeyAttestation, TPM } from "../lib/index.js";
import type { SEccParms } from "../lib/t-public/s-ecc-parms.js";
import type { SRsaParms } from "../lib/t-public/s-rsa-parms.js";
import type { SizedBuffer } from "../lib/sized-buffer.js";
import type { TpmsEccPoint } from "../lib/tpms-ecc-point.js";
import {
  createCertificate,
  createEccKey,
  createIntermediateCertificate,
  createRootCertificate,
  createRsaKey,
  type Certificate,
  type EC,
  type RSA,
} from "./spec-helper.js";

const sha1 = (data: Uint8Array) => OpenSSL.Digest.digest("SHA1", data);
const sha256 = (data: Uint8Array | string) => OpenSSL.Digest.digest("SHA256", data);
const bytes = (text: string) => new TextEncoder().encode(text);

interface Lets {
  rootKey?: EC | RSA;
  rootCertificate?: Certificate;
  attestationKey?: EC | RSA;
  attestedKey?: EC | RSA;
  certificate?: Certificate;
  certificates?: Uint8Array[];
  trustedCertificates?: Certificate[];
  certifiedKey?: Uint8Array;
  certifyInfoMagic?: number;
  certifyInfoExtraData?: Uint8Array;
  certifyInfoAttestedNameDigest?: (certifiedKey: Uint8Array) => Uint8Array;
  signatureAlgorithm?: number;
  hashAlgorithm?: number;
  signature?: (toBeSigned: Uint8Array, attestationKey: EC | RSA) => Uint8Array;
}

const qualifyingData = sha256("qualifying-data");

function rsaCertifiedKey(attestedKey: RSA): Uint8Array {
  const tPublic = new TPM.TPublic();
  tPublic.algType = TPM.ALG_RSA;
  tPublic.nameAlg = TPM.ALG_SHA1;
  const parameters = tPublic.parameters as SRsaParms;
  parameters.symmetric = TPM.ALG_NULL;
  parameters.scheme = TPM.ALG_RSASSA;
  parameters.keyBits = attestedKey.n.numBits();
  parameters.exponent = 0x00;
  (tPublic.unique as SizedBuffer).buffer = attestedKey.params.n!.toS(2);

  return tPublic.toBinaryS();
}

function eccCertifiedKey(attestedKey: EC, curveId: number, scheme: number): Uint8Array {
  const tPublic = new TPM.TPublic();
  tPublic.algType = TPM.ALG_ECC;
  tPublic.nameAlg = TPM.ALG_SHA1;
  const parameters = tPublic.parameters as SEccParms;
  parameters.symmetric = TPM.ALG_NULL;
  parameters.scheme = scheme;
  parameters.curveId = curveId;
  parameters.kdf = TPM.ALG_NULL;

  const publicKeyBytes = attestedKey.publicKey!.toBn().toS(2).slice(1);
  const coordinateLength = publicKeyBytes.length / 2;
  const unique = tPublic.unique as TpmsEccPoint;
  unique.x.buffer = publicKeyBytes.slice(0, coordinateLength);
  unique.y.buffer = publicKeyBytes.slice(coordinateLength);

  return tPublic.toBinaryS();
}

async function build(lets: Lets = {}) {
  const rootKey = lets.rootKey ?? createRsaKey();
  const rootCertificate = lets.rootCertificate ?? createRootCertificate(rootKey);
  const attestationKey = lets.attestationKey ?? createRsaKey();
  const attestedKey = lets.attestedKey ?? createRsaKey();
  const certifiedKey = lets.certifiedKey ?? rsaCertifiedKey(attestedKey as RSA);
  const certificates = lets.certificates ?? [
    (
      lets.certificate ?? (await createCertificate(attestationKey, rootCertificate, rootKey))
    ).toDer(),
  ];

  const sAttest = new TPM.SAttest();
  sAttest.magic = lets.certifyInfoMagic ?? TPM.GENERATED_VALUE;
  sAttest.attestedType = TPM.ST_ATTEST_CERTIFY;
  sAttest.extraData.buffer = lets.certifyInfoExtraData ?? qualifyingData;
  sAttest.attested.name.name.hashAlg = TPM.ALG_SHA1;
  sAttest.attested.name.name.digest = (lets.certifyInfoAttestedNameDigest ?? sha1)(certifiedKey);
  const certifyInfo = sAttest.toBinaryS();

  const signature = (lets.signature ?? ((data, key) => key.sign("SHA256", data)))(
    certifyInfo,
    attestationKey,
  );

  const keyAttestation = new KeyAttestation(
    certifyInfo,
    signature,
    certifiedKey,
    certificates,
    qualifyingData,
    {
      signatureAlgorithm: lets.signatureAlgorithm ?? TPM.ALG_RSASSA,
      hashAlgorithm: lets.hashAlgorithm ?? TPM.ALG_SHA256,
      trustedCertificates: lets.trustedCertificates ?? [rootCertificate],
    },
  );
  return { keyAttestation, attestedKey };
}

const pss: Lets = {
  signatureAlgorithm: TPM.ALG_RSAPSS,
  signature: (data, key) =>
    (key as RSA).signPss("SHA256", data, { saltLength: "max", mgf1Hash: "SHA256" }),
};

describe("TPM::KeyAttestation", () => {
  it("has a version number", () => {
    expect(KeyAttestation.VERSION).not.toBeNull();
  });

  describe("#valid?", () => {
    describe("when everything's in place", () => {
      it("returns true", async () => {
        const { keyAttestation } = await build();
        expect(keyAttestation.isValid()).toBeTruthy();
      });
    });

    describe("when using a certificate signed by default trusted certificates", () => {
      const trustedCertificates = [...KeyAttestation.TRUSTED_CERTIFICATES];

      for (const intermediateCert of KeyAttestation.TRUSTED_CERTIFICATES.filter(
        (certificate) => !certificate.subject.equals(certificate.issuer),
      )) {
        describe(`when signed by intermediate certificate
          ${intermediateCert.subject.toString()}`, () => {
          it("returns true", async () => {
            const rootKey = createRsaKey();
            const rootCertificate = trustedCertificates.find((trustedCertificate) =>
              trustedCertificate.subject.equals(intermediateCert.issuer),
            )!;
            rootCertificate.publicKey = rootKey;
            rootCertificate.sign(rootKey, OpenSSL.Digest.new("SHA256"));

            const intermediateKey = createRsaKey();
            intermediateCert.publicKey = intermediateKey;
            intermediateCert.sign(rootKey, OpenSSL.Digest.new("SHA256"));

            const attestationKey = createRsaKey();
            const { keyAttestation } = await build({
              trustedCertificates,
              attestationKey,
              certificate: await createCertificate(
                attestationKey,
                intermediateCert,
                intermediateKey,
              ),
            });
            expect(keyAttestation.isValid()).toBeTruthy();
          });
        });
      }

      for (const rootCert of KeyAttestation.TRUSTED_CERTIFICATES.filter((certificate) =>
        certificate.subject.equals(certificate.issuer),
      )) {
        describe(`when signed by root certificate
          ${rootCert.subject.toString()}`, () => {
          it("returns true", async ({ skip }) => {
            const withDuplicateSubject = KeyAttestation.TRUSTED_CERTIFICATES.some(
              (c) => !c.serial.equals(rootCert.serial) && c.subject.equals(rootCert.subject),
            );
            skip(
              withDuplicateSubject,
              "Re-instante once https://github.com/ruby/openssl/issues/389 is released",
            );

            const rootKey = createRsaKey();
            rootCert.publicKey = rootKey;
            rootCert.sign(rootKey, OpenSSL.Digest.new("SHA256"));

            const { keyAttestation } = await build({
              trustedCertificates,
              rootKey,
              rootCertificate: rootCert,
            });
            expect(keyAttestation.isValid()).toBeTruthy();
          });
        });
      }
    });

    describe("when the AIK certificate is issued by an intermediate CA", () => {
      async function issued(extendedKeyUsage: string | null) {
        const rootKey = createRsaKey();
        const rootCertificate = createRootCertificate(rootKey);
        const intermediateKey = createRsaKey();
        const intermediateCertificate = createIntermediateCertificate(
          intermediateKey,
          rootCertificate,
          rootKey,
          { extendedKeyUsage },
        );
        const attestationKey = createRsaKey();
        const certificate = await createCertificate(
          attestationKey,
          intermediateCertificate,
          intermediateKey,
        );
        return {
          rootKey,
          rootCertificate,
          intermediateKey,
          intermediateCertificate,
          attestationKey,
          certificate,
          certificates: [certificate.toDer(), intermediateCertificate.toDer()],
        };
      }

      describe("without an extended key usage", () => {
        it("returns true", async () => {
          const { keyAttestation } = await build(await issued(null));
          expect(keyAttestation.isValid()).toBeTruthy();
        });
      });

      describe("restricted to the AIK certificate purpose", () => {
        it("returns true", async () => {
          const { keyAttestation } = await build(await issued("2.23.133.8.3"));
          expect(keyAttestation.isValid()).toBeTruthy();
        });
      });

      describe("restricted to several purposes, including the AIK certificate one", () => {
        it("returns true", async () => {
          const { keyAttestation } = await build(
            await issued("1.3.6.1.4.1.311.21.36,2.23.133.8.3"),
          );
          expect(keyAttestation.isValid()).toBeTruthy();
        });
      });

      describe("allowed for any purpose", () => {
        it("returns true", async () => {
          const { keyAttestation } = await build(await issued("anyExtendedKeyUsage"));
          expect(keyAttestation.isValid()).toBeTruthy();
        });
      });

      describe("restricted to an unrelated purpose", () => {
        it("returns false", async () => {
          const { keyAttestation } = await build(await issued("serverAuth"));
          expect(keyAttestation.isValid()).toBeFalsy();
          expect(keyAttestation.key()).toBeNull();
        });

        describe("and the intermediate CA is in the trusted certificates instead of being sent", () => {
          it("returns false", async () => {
            const lets = await issued("serverAuth");
            const { rootCertificate, rootKey, intermediateCertificate, certificate } = lets;
            rootCertificate.serial = 1;
            rootCertificate.sign(rootKey, OpenSSL.Digest.new("SHA256"));

            const { keyAttestation } = await build({
              ...lets,
              certificates: [certificate.toDer()],
              trustedCertificates: [rootCertificate, intermediateCertificate],
            });
            expect(keyAttestation.isValid()).toBeFalsy();
          });
        });

        describe("and it issued another intermediate CA that is unrestricted", () => {
          it("returns false", async () => {
            const lets = await issued("serverAuth");
            const secondIntermediateKey = createRsaKey();
            const secondIntermediateCertificate = createIntermediateCertificate(
              secondIntermediateKey,
              lets.intermediateCertificate,
              lets.intermediateKey,
            );
            const certificate = await createCertificate(
              lets.attestationKey,
              secondIntermediateCertificate,
              secondIntermediateKey,
            );

            const { keyAttestation } = await build({
              ...lets,
              certificates: [
                certificate.toDer(),
                secondIntermediateCertificate.toDer(),
                lets.intermediateCertificate.toDer(),
              ],
            });
            expect(keyAttestation.isValid()).toBeFalsy();
          });
        });
      });

      describe("and an unrelated restricted CA is sent too", () => {
        it("returns true", async () => {
          const lets = await issued(null);
          const unrelatedCertificate = createIntermediateCertificate(
            createRsaKey(),
            lets.rootCertificate,
            lets.rootKey,
            { extendedKeyUsage: "serverAuth" },
          );
          const { keyAttestation } = await build({
            ...lets,
            certificates: [
              lets.certificate,
              lets.intermediateCertificate,
              unrelatedCertificate,
            ].map((certificate) => certificate.toDer()),
          });
          expect(keyAttestation.isValid()).toBeTruthy();
        });
      });
    });

    describe("when RSA PSS algorithm", () => {
      it("returns true", async () => {
        const { keyAttestation } = await build(pss);
        expect(keyAttestation.isValid()).toBeTruthy();
      });
    });

    describe("when ECDSA algorithm", () => {
      function ecdsa(curveId: number, hashAlgorithm: number, hashFunction: string) {
        const attestedKey = createEccKey(curveId);
        return {
          rootKey: createEccKey(curveId),
          attestationKey: createEccKey(curveId) as EC | RSA,
          attestedKey,
          signatureAlgorithm: TPM.ALG_ECDSA,
          hashAlgorithm,
          certifiedKey: eccCertifiedKey(attestedKey, curveId, TPM.ALG_ECDSA),
          signature: (data: Uint8Array, key: EC | RSA) => key.sign(hashFunction, data),
        };
      }

      it("returns true", async () => {
        const lets = ecdsa(TPM.ECC_NIST_P256, TPM.ALG_SHA256, "SHA256");
        const { keyAttestation } = await build(lets);
        expect(keyAttestation.isValid()).toBeTruthy();

        const key = keyAttestation.key() as EC;
        expect(key).toBeInstanceOf(OpenSSL.PKey.EC);
        expect(key.group.curveName).toBe("prime256v1");
        expect(key.publicKey!.equals(lets.attestedKey.publicKey)).toBe(true);
      });

      describe("when P384 curve", () => {
        it("returns true", async () => {
          const lets = ecdsa(TPM.ECC_NIST_P384, TPM.ALG_SHA384, "SHA384");
          const { keyAttestation } = await build(lets);
          expect(keyAttestation.isValid()).toBeTruthy();

          const key = keyAttestation.key() as EC;
          expect(key).toBeInstanceOf(OpenSSL.PKey.EC);
          expect(key.group.curveName).toBe("secp384r1");
          expect(key.publicKey!.equals(lets.attestedKey.publicKey)).toBe(true);
        });
      });

      describe("when P521 curve", () => {
        it("returns true", async () => {
          const lets = ecdsa(TPM.ECC_NIST_P521, TPM.ALG_SHA512, "SHA512");
          const { keyAttestation } = await build(lets);
          expect(keyAttestation.isValid()).toBeTruthy();

          const key = keyAttestation.key() as EC;
          expect(key).toBeInstanceOf(OpenSSL.PKey.EC);
          expect(key.group.curveName).toBe("secp521r1");
          expect(key.publicKey!.equals(lets.attestedKey.publicKey)).toBe(true);
        });
      });

      describe("when the key of the AIK certificate is an RSA key", () => {
        it("returns true", async () => {
          const lets = {
            ...ecdsa(TPM.ECC_NIST_P256, TPM.ALG_SHA256, "SHA256"),
            rootKey: createRsaKey(),
            attestationKey: createRsaKey(),
            signatureAlgorithm: TPM.ALG_RSASSA,
          };
          const { keyAttestation } = await build(lets);
          expect(keyAttestation.isValid()).toBeTruthy();

          const key = keyAttestation.key() as EC;
          expect(key).toBeInstanceOf(OpenSSL.PKey.EC);
          expect(key.group.curveName).toBe("prime256v1");
          expect(key.publicKey!.equals(lets.attestedKey.publicKey)).toBe(true);
        });
      });
    });

    describe("when signature is invalid", () => {
      describe("because is signed with a different hash function", () => {
        it("returns false", async () => {
          const { keyAttestation } = await build({
            signature: (data, key) => key.sign("SHA1", data),
          });
          expect(keyAttestation.isValid()).toBeFalsy();
        });
      });

      describe("because it was signed with an incorrect key", () => {
        it("returns false", async () => {
          const { keyAttestation } = await build({
            signature: (data) => createRsaKey().sign("SHA256", data),
          });
          expect(keyAttestation.isValid()).toBeFalsy();
        });
      });

      describe("because it was signed over different data", () => {
        it("returns false", async () => {
          const { keyAttestation } = await build({
            signature: (_data, key) => key.sign("SHA256", "other data"),
          });
          expect(keyAttestation.isValid()).toBeFalsy();
        });
      });

      describe("because it is nonsense", () => {
        it("returns false", async () => {
          const { keyAttestation } = await build({ signature: () => bytes("corrupted signature") });
          expect(keyAttestation.isValid()).toBeFalsy();
        });
      });
    });

    describe("when certify info is invalid", () => {
      describe("because magic is not TPM_GENERATED_VALUE", () => {
        it("returns false", async () => {
          const { keyAttestation } = await build({ certifyInfoMagic: TPM.GENERATED_VALUE + 1 });
          expect(keyAttestation.isValid()).toBeFalsy();
        });
      });

      describe("because extraData is not using the correct algorithm", () => {
        it("returns false", async () => {
          const { keyAttestation } = await build({
            certifyInfoExtraData: sha1(bytes("qualifying-data")),
          });
          expect(keyAttestation.isValid()).toBeFalsy();
        });
      });

      describe("because attested name is not a valid name for attested object", () => {
        describe("because it was hashed on different data", () => {
          it("returns false", async () => {
            const { keyAttestation } = await build({
              certifyInfoAttestedNameDigest: (certifiedKey) =>
                sha1(concat(certifiedKey, bytes("X"))),
            });
            expect(keyAttestation.isValid()).toBeFalsy();
          });
        });

        describe("because it was hashed with a different algorithm", () => {
          it("returns false", async () => {
            const { keyAttestation } = await build({ certifyInfoAttestedNameDigest: sha256 });
            expect(keyAttestation.isValid()).toBeFalsy();
          });
        });
      });
    });
  });

  describe("#key", () => {
    const key = async (lets?: Lets) => {
      const { keyAttestation, attestedKey } = await build(lets);
      return { key: keyAttestation.key() as RSA, attestedKey: attestedKey as RSA };
    };

    describe("when everything's in place", () => {
      it("returns a public RSA key with correct size", async () => {
        expect((await key()).key.n.numBits()).toBe(1024);
      });

      it("returns a public RSA key with correct RSA modulus", async () => {
        const { key: publicKey, attestedKey } = await key();
        expect(publicKey.n.toI()).toBe(attestedKey.n.toI());
      });

      it("returns a public RSA key with correct RSA exponent", async () => {
        const { key: publicKey, attestedKey } = await key();
        expect(publicKey.e.toI()).toBe(attestedKey.e.toI());
      });
    });

    describe("when RSA PSS algorithm", () => {
      it("returns a public RSA key with correct size", async () => {
        expect((await key(pss)).key.n.numBits()).toBe(1024);
      });

      it("returns a public RSA key with correct RSA modulus", async () => {
        const { key: publicKey, attestedKey } = await key(pss);
        expect(publicKey.n.toI()).toBe(attestedKey.n.toI());
      });

      it("returns a public RSA key with correct RSA exponent", async () => {
        const { key: publicKey, attestedKey } = await key(pss);
        expect(publicKey.e.toI()).toBe(attestedKey.e.toI());
      });
    });

    describe("when ECDSA algorithm", () => {
      describe("when the scheme parameter from pubArea is TPM_ALG_NULL", () => {
        async function buildWithCurve(tPublicCurveId: number) {
          const attestedKey = createEccKey(TPM.ECC_NIST_P256);
          const { keyAttestation } = await build({
            rootKey: createEccKey(TPM.ECC_NIST_P256),
            attestationKey: createEccKey(TPM.ECC_NIST_P256),
            attestedKey,
            signatureAlgorithm: TPM.ALG_ECDSA,
            certifiedKey: eccCertifiedKey(attestedKey, tPublicCurveId, TPM.ALG_NULL),
          });
          return { keyAttestation, attestedKey };
        }

        describe("when t_public.parameters and t_public.unique are compatible", () => {
          it("returns a public ECDSA key with the correct properties", async () => {
            const { keyAttestation, attestedKey } = await buildWithCurve(TPM.ECC_NIST_P256);
            const publicKey = keyAttestation.key() as EC;
            expect(publicKey).toBeInstanceOf(OpenSSL.PKey.EC);
            expect(publicKey.group.curveName).toBe("prime256v1");
            expect(publicKey.publicKey!.equals(attestedKey.publicKey)).toBe(true);
          });
        });

        describe("when t_public.parameters and t_public.unique are incompatible", () => {
          it("returns nil", async () => {
            const { keyAttestation } = await buildWithCurve(TPM.ECC_NIST_P384);
            expect(keyAttestation.key()).toBeNull();
          });
        });
      });
    });

    describe("when is not valid", () => {
      let keyAttestation: KeyAttestation;

      beforeEach(async () => {
        ({ keyAttestation } = await build());
        const isValid = vi.spyOn(keyAttestation, "isValid").mockReturnValue(false);
        return () => expect(isValid).toHaveBeenCalledOnce();
      });

      it("returns nil", () => {
        expect(keyAttestation.key()).toBeNull();
      });
    });
  });
});
